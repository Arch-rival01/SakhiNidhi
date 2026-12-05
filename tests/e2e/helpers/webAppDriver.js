import { APP_ORIGIN } from './browser.js';

const LANGUAGE_PATTERNS = {
  hi: [/^\s*हिन्दी\s*$/i, /\bhindi\b/i, 'हिन्दी'],
  en: [/^\s*en\s*$/i, /\benglish\b/i],
  sat: ['ᱥᱟᱱᱛᱟᱲᱤ', /\bsanth?ali\b/i],
  ho: ['हो (Ho)', /^\s*हो\s*$/, 'ᱦᱳ'],
  unr: ['मुंडारी (Mundari)', 'मुंडारी', /\bmundari\b/i, 'ᱢᱩᱱᱰᱟᱨᱤ'],
  mun: ['मुंडारी (Mundari)', 'मुंडारी', /\bmundari\b/i, 'ᱢᱩᱱᱰᱟᱨᱤ']
};

const TAB_PATTERNS = {
  home: ['होम', 'Home', 'ᱚᱲᱟᱜ', 'ओड़ाक्', 'ओड़ा:'],
  meeting: ['बैठक', 'Meeting', 'ᱫᱩᱯᱩᱲᱩᱵ', 'दुपुड़ुब', 'मीटिंग'],
  loans: ['ऋण', 'Loans', 'Loan', 'ᱨᱤᱱ', 'रिन'],
  ckyc: ['CKYC', 'सीकेवाईसी', 'केवाईसी'],
  reports: ['रिपोर्ट', 'Reports', 'Report', 'ᱨᱤᱯᱳᱨᱴ'],
  bank: ['बैंक', 'Bank', 'NRLM']
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function resetBrowserState(page) {
  const currentUrl = page.url();
  if (!currentUrl.startsWith(APP_ORIGIN)) {
    await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
  }

  await page.evaluate(async () => {
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }

    // Try a full database delete first.
    await new Promise((resolve) => {
      try {
        const req = indexedDB.deleteDatabase('SakhiNidhiDB');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
        setTimeout(resolve, 400);
      } catch {
        resolve();
      }
    });

    // deleteDatabase is frequently blocked by an open Dexie connection, which
    // would leak demo data across tests. Force-clear every object store too.
    await new Promise((resolve) => {
      let req;
      try {
        req = indexedDB.open('SakhiNidhiDB');
      } catch {
        resolve();
        return;
      }
      req.onupgradeneeded = () => {
        // Fresh database; nothing to clear.
      };
      req.onsuccess = () => {
        const idb = req.result;
        try {
          const storeNames = Array.from(idb.objectStoreNames);
          if (storeNames.length === 0) {
            idb.close();
            resolve();
            return;
          }
          const tx = idb.transaction(storeNames, 'readwrite');
          tx.oncomplete = () => {
            idb.close();
            resolve();
          };
          tx.onerror = () => {
            idb.close();
            resolve();
          };
          tx.onabort = () => {
            idb.close();
            resolve();
          };
          for (const name of storeNames) {
            try {
              tx.objectStore(name).clear();
            } catch {
              // ignore individual store errors
            }
          }
        } catch {
          try {
            idb.close();
          } catch {
            // ignore
          }
          resolve();
        }
      };
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
      setTimeout(resolve, 1200);
    });
  });

  // Reload so the app re-initializes its i18n language and in-memory state
  // from the now-cleared storage. Without this, a language selected by a
  // previous test (e.g. Santali) leaks into the next test via the SPA's
  // already-initialized i18n singleton.
  await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
  await delay(150);
}

export async function findAndClickByText(page, patterns, options = {}) {
  const {
    selector = 'button, a, [role="button"]',
    timeout = 8000,
    index = 0
  } = options;

  const patternList = Array.isArray(patterns) ? patterns : [patterns];
  const serializedPatterns = patternList.map((p) =>
    p instanceof RegExp ? { type: 'regex', source: p.source, flags: p.flags } : { type: 'text', value: String(p) }
  );

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const clicked = await page.evaluate((sel, pats, targetIdx) => {
      const candidates = Array.from(document.querySelectorAll(sel));
      const matches = [];
      for (const el of candidates) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const text = [
          el.innerText || el.textContent || '',
          el.getAttribute('aria-label') || '',
          el.getAttribute('title') || ''
        ].join(' ').trim();

        const matched = pats.some((p) => {
          if (p.type === 'regex') {
            return new RegExp(p.source, p.flags).test(text);
          }
          return text.toLowerCase().includes(p.value.toLowerCase());
        });

        if (matched) {
          matches.push(el);
        }
      }

      const target = matches[targetIdx];
      if (!target) return null;
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
      target.click();
      return (target.innerText || target.getAttribute('aria-label') || '').trim();
    }, selector, serializedPatterns, index);

    if (clicked !== null) {
      await delay(120);
      return clicked;
    }
    await delay(100);
  }

  throw new Error(`Timed out waiting for clickable element matching [${patternList.join(', ')}]`);
}

async function waitForAppShell(page, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const ready = await page.evaluate(() => {
      const hasMain = Boolean(document.querySelector('main'));
      const hasNav = Boolean(document.querySelector('nav'));
      const hasHeader = Boolean(document.querySelector('header'));
      return hasMain && (hasNav || hasHeader);
    });
    if (ready) return true;
    await delay(100);
  }
  return false;
}

export async function enterDemoOrOnboard(page, options = {}) {
  const {
    mode = 'demo',
    groupName = 'टेस्ट सखी मंडल',
    village = 'रांची',
    members = []
  } = options;

  const url = page.url();
  if (!url.startsWith(APP_ORIGIN)) {
    await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
  }

  // If on LandingPage, click "Try Demo in Browser" / "डेमो"
  const currentPath = await page.evaluate(() => window.location.pathname);
  if (currentPath === '/' || currentPath === '') {
    try {
      await findAndClickByText(
        page,
        ['Try Demo in Browser', 'ब्राउज़र में डेमो', 'डेमो (Demo)', 'Demo'],
        { timeout: 5000 }
      );
    } catch {
      await page.goto(`${APP_ORIGIN}/app`, { waitUntil: 'domcontentloaded' });
    }
  }

  await delay(300);

  if (await waitForAppShell(page, 2500)) {
    if (mode === 'demo') return { mode: 'demo', entered: true };
  }

  // Check if Onboarding rendered
  const hasLoadDemo = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('button')).some((b) =>
      /Load Demo Data|डेमो डेटा/i.test(b.innerText || '')
    );
  });

  if (mode === 'demo' && hasLoadDemo) {
    await findAndClickByText(page, ['Load Demo Data', 'डेमो डेटा'], { timeout: 5000 });
    await waitForAppShell(page, 10000);
    return { mode: 'demo', entered: true };
  }

  if (mode === 'create') {
    // If Samiti selector is shown, click Create New
    try {
      await findAndClickByText(page, ['नया सखी मंडल', 'समूह बनाएं', 'Create'], { timeout: 2000 });
    } catch {
      // Already on wizard
    }

    // Step 1 -> Step 2 (Language -> Group details)
    try {
      await findAndClickByText(page, ['आगे बढ़ें', 'Next', 'Continue'], { timeout: 2500 });
    } catch {
      // ignore
    }

    await page.evaluate((gName, gVillage) => {
      const inputs = Array.from(document.querySelectorAll('input[type="text"], input:not([type])'));
      if (inputs[0]) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inputs[0], gName);
        inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (inputs[1]) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inputs[1], gVillage);
        inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, groupName, village);

    // Advance remaining wizard steps
    for (let stepIdx = 0; stepIdx < 3; stepIdx++) {
      if (stepIdx === 2 && members.length > 0) {
        for (const mName of members) {
          await page.evaluate((name) => {
            const inputs = Array.from(document.querySelectorAll('input[type="text"], input:not([type])'));
            const target = inputs[inputs.length - 1];
            if (target) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
              setter.call(target, name);
              target.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }, mName);
          try {
            await findAndClickByText(page, ['जोड़ें', 'Add'], { timeout: 1500 });
          } catch {
            // ignore
          }
        }
      }
      try {
        await findAndClickByText(
          page,
          ['आगे बढ़ें', 'Next', 'शुरू करें', 'Finish', 'तैयार करें', 'Save'],
          { timeout: 2500 }
        );
      } catch {
        break;
      }
    }

    await waitForAppShell(page, 10000);
    return { mode: 'create', groupName, entered: true };
  }

  await waitForAppShell(page, 8000);
  return { mode, entered: true };
}

export async function switchLanguage(page, langCode) {
  const canonical = String(langCode || 'hi').toLowerCase();
  const patterns = LANGUAGE_PATTERNS[canonical] || [langCode];

  let clicked = false;
  try {
    await findAndClickByText(page, patterns, { selector: 'button', timeout: 1500 });
    clicked = true;
  } catch {
    // On mobile viewport, language pill in AppShell header must be opened first
    const openedMenu = await page.evaluate(() => {
      const headerButtons = Array.from(document.querySelectorAll('header button'));
      const pill = headerButtons.find((btn) =>
        /हिन्दी|ᱥᱟᱱᱛᱟᱲᱤ|हो|मुंडारी|EN|हों|ᱦᱳ|ᱢᱩᱱᱰᱟᱨᱤ/i.test(btn.innerText || '')
      );
      if (pill) {
        pill.click();
        return true;
      }
      return false;
    });

    if (openedMenu) {
      await delay(150);
      await findAndClickByText(page, patterns, { selector: 'button', timeout: 3000 });
      clicked = true;
    }
  }

  if (!clicked) {
    throw new Error(`Could not find language button/chip for "${langCode}"`);
  }

  await delay(150);

  return await page.evaluate(() => ({
    htmlLang: document.documentElement.lang,
    bodyClasses: Array.from(document.body?.classList || []),
    storedLang: localStorage.getItem('sakhinidhi_lang')
  }));
}

export async function navigateTab(page, tab) {
  const key = String(tab || 'home').toLowerCase();
  const patterns = TAB_PATTERNS[key] || [tab];

  await findAndClickByText(page, patterns, {
    selector: 'aside button, nav button, header button',
    timeout: 6000
  });
  await delay(200);

  return await page.evaluate(() => ({
    pathname: window.location.pathname,
    heading: document.querySelector('main h1, main h2, main h3, main button')?.innerText?.trim() || '',
    mainText: document.querySelector('main')?.innerText?.trim() || ''
  }));
}
