import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  ROOT_DIR,
  DIST_DIR,
  APP_ORIGIN,
  launchBrowser,
  closeBrowser,
  createAppPage,
  getPageDiagnostics,
  assertNoHorizontalOverflow,
  assertSingleFingerVerticalScroll,
  assertNoOverlappingElements
} from './helpers/browser.js';
import { resetBrowserState, findAndClickByText, enterDemoOrOnboard } from './helpers/webAppDriver.js';

describe('Tier 1 Web E2E — F1–F4: Landing, Scroll, Optimization & Direct APK Download', () => {
  let browser;

  beforeAll(async () => {
    browser = await launchBrowser();
  }, 45000);

  afterAll(async () => {
    await closeBrowser(browser);
  }, 30000);

  // =========================================================================
  // F1: Web Mobile Scroll Fix (5 tests)
  // =========================================================================
  describe('F1: Web Mobile Scroll Fix', () => {
    it('E2E-F1.1: Viewport meta tag permits user scaling (no user-scalable=no or maximum-scale=1.0)', async () => {
      const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
      const metaMatch = indexHtml.match(/<meta[^>]*name=["']viewport["'][^>]*>/i);
      expect(metaMatch).not.toBeNull();
      const rawContent = metaMatch[0].toLowerCase();
      expect(rawContent).not.toContain('user-scalable=no');
      expect(rawContent).not.toMatch(/maximum-scale\s*=\s*1(\.0+)?(?:\D|$)/);

      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const liveMeta = await page.evaluate(
          () => document.querySelector('meta[name="viewport"]')?.getAttribute('content') || ''
        );
        expect(liveMeta.toLowerCase()).not.toContain('user-scalable=no');
        expect(liveMeta.toLowerCase()).not.toMatch(/maximum-scale\s*=\s*1(\.0+)?(?:\D|$)/);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F1.2: 375x812 landing page does not lock html/body vertical scroll and advances scrollY', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const scrollInfo = await assertSingleFingerVerticalScroll(page);
        expect(scrollInfo.scrollHeight).toBeGreaterThan(scrollInfo.clientHeight);
        expect(scrollInfo.scrollY).toBeGreaterThan(200);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F1.3: Single-finger touch drag simulation scrolls landing page without two-finger trap', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812, isMobile: true, hasTouch: true } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        await page.evaluate(() => window.scrollTo(0, 0));

        const client = await page.createCDPSession();
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: 180, y: 600, id: 1 }]
        });
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 180, y: 220, id: 1 }]
        });
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: []
        });
        await new Promise((r) => setTimeout(r, 200));

        const scrollY = await page.evaluate(() => window.scrollY);
        expect(scrollY).toBeGreaterThan(100);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F1.4: Navigating / -> /app (AppShell) -> back to / restores document vertical scrolling', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await resetBrowserState(page);
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await enterDemoOrOnboard(page, { mode: 'demo' });
        const appUrl = page.url();
        expect(appUrl).toContain('/app');

        await page.evaluate(() => window.history.back());
        await page.waitForFunction(
          () => window.location.pathname === '/' && Boolean(document.querySelector('h1')),
          { timeout: 8000 }
        );

        const styles = await page.evaluate(() => ({
          htmlOverflow: getComputedStyle(document.documentElement).overflowY,
          bodyOverflow: getComputedStyle(document.body).overflowY
        }));
        expect(styles.htmlOverflow).not.toBe('hidden');
        expect(styles.bodyOverflow).not.toBe('hidden');

        const scrollInfo = await assertSingleFingerVerticalScroll(page);
        expect(scrollInfo.scrollY).toBeGreaterThan(150);
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F1.5: Inside /app at 375x812, main container scrolls vertically while header & nav stay pinned', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const metrics = await page.evaluate(async () => {
          const main = document.querySelector('main');
          const header = document.querySelector('header');
          const nav = document.querySelector('nav');
          if (!main || !header || !nav) {
            return { missing: true };
          }
          const initialTop = main.scrollTop;
          main.scrollTop = 250;
          await new Promise((r) => setTimeout(r, 80));
          const afterTop = main.scrollTop;
          const hRect = header.getBoundingClientRect();
          const nRect = nav.getBoundingClientRect();
          return {
            missing: false,
            scrollHeight: main.scrollHeight,
            clientHeight: main.clientHeight,
            initialTop,
            afterTop,
            headerTop: hRect.top,
            headerBottom: hRect.bottom,
            navTop: nRect.top,
            navBottom: nRect.bottom,
            vh: window.innerHeight
          };
        });

        expect(metrics.missing).toBe(false);
        expect(metrics.headerTop).toBeGreaterThanOrEqual(-1);
        expect(metrics.navBottom).toBeLessThanOrEqual(metrics.vh + 2);
        if (metrics.scrollHeight > metrics.clientHeight) {
          expect(metrics.afterTop).toBeGreaterThan(metrics.initialTop);
        }
      } finally {
        await page.close();
      }
    }, 40000);
  });

  // =========================================================================
  // F2: Web Responsive Landing & Demo Section (5 tests)
  // =========================================================================
  describe('F2: Web Responsive Landing & Demo Section', () => {
    it('E2E-F2.1: Landing page has zero horizontal overflow at 375x812 mobile viewport', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const metrics = await assertNoHorizontalOverflow(page);
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F2.2: Landing page has zero horizontal overflow at 1280x800 desktop viewport', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const metrics = await assertNoHorizontalOverflow(page);
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F2.3: Sticky navbar elements do not overlap or clip at 375px and 1280px, and mobile menu toggles cleanly', async () => {
      const mobilePage = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await mobilePage.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await mobilePage.waitForSelector('header', { timeout: 8000 });
        const mobileNav = await assertNoOverlappingElements(mobilePage, 'header a, header button');
        expect(mobileNav.checkedCount).toBeGreaterThanOrEqual(3);

        await mobilePage.click('button[aria-label="Toggle navigation menu"]');
        await new Promise((r) => setTimeout(r, 150));
        const expanded = await mobilePage.evaluate(() =>
          document.querySelector('button[aria-label="Toggle navigation menu"]')?.getAttribute('aria-expanded')
        );
        expect(expanded).toBe('true');
        await assertNoHorizontalOverflow(mobilePage);
      } finally {
        await mobilePage.close();
      }

      const desktopPage = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await desktopPage.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await desktopPage.waitForSelector('header', { timeout: 8000 });
        const desktopNav = await assertNoOverlappingElements(desktopPage, 'header a, header button');
        expect(desktopNav.checkedCount).toBeGreaterThanOrEqual(6);
      } finally {
        await desktopPage.close();
      }
    }, 40000);

    it('E2E-F2.4: "Try Demo in Browser" CTA is visible, non-overlapping, and navigates to /app without overflow', async () => {
      for (const vp of [
        { width: 375, height: 812, isMobile: true, hasTouch: true },
        { width: 1280, height: 800, isMobile: false, hasTouch: false }
      ]) {
        const page = await createAppPage(browser, { viewport: vp });
        try {
          await resetBrowserState(page);
          await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('h1', { timeout: 8000 });
          await assertNoOverlappingElements(page, 'section button, section a');

          await findAndClickByText(page, ['Try Demo in Browser'], { timeout: 5000 });
          await page.waitForFunction(() => window.location.pathname === '/app' && Boolean(document.querySelector('main')), {
            timeout: 10000
          });
          await assertNoHorizontalOverflow(page);
        } finally {
          await page.close();
        }
      }
    }, 45000);

    it('E2E-F2.5: Smartphone preview mockup tabs (Meeting, Loans, CKYC) and attendance toggles work without overflow', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await findAndClickByText(page, ['सीता मुर्मू'], { selector: 'button', timeout: 5000 });
        const afterToggleText = await page.evaluate(() => document.body.innerText);
        expect(afterToggleText).toContain('3/4');
        expect(afterToggleText).toContain('₹300');

        await findAndClickByText(page, ['ऋण', 'Loans'], { selector: 'button', timeout: 5000 });
        await page.waitForFunction(() => document.body.innerText.includes('₹12,000'), { timeout: 3000 });

        await findAndClickByText(page, ['CKYC'], { selector: 'button', timeout: 5000 });
        await page.waitForFunction(() => document.body.innerText.includes('100 / 100'), { timeout: 3000 });

        await assertNoHorizontalOverflow(page);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F3: Web Landing Simplification & Speed (5 tests)
  // =========================================================================
  describe('F3: Web Landing Simplification & Speed', () => {
    it('E2E-F3.1: Landing page renders hero & primary CTAs under 1500ms even when /api/sync stalls (non-blocking)', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        syncMode: 'slow',
        syncDelayMs: 5000
      });
      try {
        const start = Date.now();
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(
          () => Boolean(document.querySelector('h1')) && document.body.innerText.includes('Download Android APK'),
          { timeout: 3000 }
        );
        const elapsed = Date.now() - start;
        expect(elapsed).toBeLessThan(1500);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F3.2: /download route renders download heading & button under 1500ms without awaiting syncNow()', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        syncMode: 'slow',
        syncDelayMs: 5000
      });
      try {
        const start = Date.now();
        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(
          () => Boolean(document.querySelector('main h2')) && document.body.innerText.includes('/downloads/sakhinidhi.apk'),
          { timeout: 3000 }
        );
        const elapsed = Date.now() - start;
        expect(elapsed).toBeLessThan(1500);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F3.3: Initial landing assets are code-split and voice chimes are lazily generated only on demand', async () => {
      const assetsDir = path.join(DIST_DIR, 'assets');
      const assetFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
      expect(assetFiles.length).toBeGreaterThanOrEqual(5);
      expect(assetFiles.some((f) => /LandingPage/i.test(f))).toBe(true);
      expect(assetFiles.some((f) => /CKYC/i.test(f))).toBe(true);
      expect(assetFiles.some((f) => /Reports/i.test(f))).toBe(true);

      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.evaluateOnNewDocument(() => {
          window.__audioCtxCalls = 0;
          const OrigCtx = window.AudioContext || window.webkitAudioContext;
          if (OrigCtx) {
            const Patched = function (...args) {
              window.__audioCtxCalls += 1;
              return new OrigCtx(...args);
            };
            Patched.prototype = OrigCtx.prototype;
            window.AudioContext = Patched;
            window.webkitAudioContext = Patched;
          }
        });
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const audioCtxCalls = await page.evaluate(() => window.__audioCtxCalls);
        expect(audioCtxCalls).toBe(0);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F3.4: Logo asset loads with non-zero dimensions and is size-optimized (<= 150 KB)', async () => {
      const logoPath = path.join(ROOT_DIR, 'public', 'logo.png');
      const stat = fs.statSync(logoPath);
      expect(stat.size).toBeGreaterThan(0);
      expect(stat.size).toBeLessThanOrEqual(150 * 1024);

      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'load' });
        await page.waitForSelector('img[src="/logo.png"]', { timeout: 8000 });
        const imgs = await page.evaluate(() =>
          Array.from(document.querySelectorAll('img')).map((img) => ({
            src: img.getAttribute('src'),
            complete: img.complete,
            naturalWidth: img.naturalWidth
          }))
        );
        expect(imgs.length).toBeGreaterThan(0);
        for (const img of imgs) {
          expect(img.complete).toBe(true);
          expect(img.naturalWidth).toBeGreaterThan(0);
        }
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F3.5: Landing page renders and scrolls with zero uncaught pageerror or console.error', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 }, syncMode: 'offline' });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await new Promise((r) => setTimeout(r, 200));

        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
        expect(diag.errorCollector.consoleErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F4: Direct APK Download & Missing-Binary Notice (5 tests)
  // =========================================================================
  describe('F4: Direct APK Download & Missing-Binary Notice', () => {
    it('E2E-F4.1: Clicking "Download Android APK" issues HEAD /downloads/sakhinidhi.apk and never redirects to GitHub 404', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        apkMode: 'missing'
      });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await findAndClickByText(page, ['Download Android APK'], { timeout: 5000 });
        await new Promise((r) => setTimeout(r, 250));

        const diag = getPageDiagnostics(page);
        expect(diag.apkRequests.some((r) => r.method === 'HEAD' && r.pathname === '/downloads/sakhinidhi.apk')).toBe(true);
        expect(diag.externalDownloadRequests).toEqual([]);
        expect(page.url()).toBe(`${APP_ORIGIN}/`);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F4.2: When /downloads/sakhinidhi.apk is absent (404), clicking Download shows in-page alert and mounted Toast', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        apkMode: 'missing'
      });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await findAndClickByText(page, ['Download Android APK'], { timeout: 5000 });
        await page.waitForSelector('[data-testid="apk-missing-notice"], [role="alert"]', { timeout: 5000 });

        const noticeInfo = await page.evaluate(() => {
          const alertEl = document.querySelector('[data-testid="apk-missing-notice"]') || document.querySelector('[role="alert"]');
          return {
            alertText: alertEl ? alertEl.innerText : '',
            bodyText: document.body.innerText
          };
        });
        expect(noticeInfo.alertText).toContain('/downloads/sakhinidhi.apk');
        expect(noticeInfo.bodyText).toMatch(/लोकल APK फ़ाइल अभी उपलब्ध नहीं है|APK Binary Not Generated Yet/i);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F4.3: When /downloads/sakhinidhi.apk returns 200 APK MIME, clicking Download triggers local APK download without error notice', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        apkMode: 'valid'
      });
      try {
        await page.evaluateOnNewDocument(() => {
          window.__downloadedAnchors = [];
          const origClick = HTMLAnchorElement.prototype.click;
          HTMLAnchorElement.prototype.click = function (...args) {
            window.__downloadedAnchors.push({
              href: this.getAttribute('href') || this.href,
              download: this.getAttribute('download')
            });
            return origClick.apply(this, args);
          };
        });

        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await findAndClickByText(page, ['Download Android APK'], { timeout: 5000 });
        await new Promise((r) => setTimeout(r, 300));

        const state = await page.evaluate(() => ({
          anchors: window.__downloadedAnchors || [],
          hasMissingNotice: Boolean(document.querySelector('[data-testid="apk-missing-notice"]'))
        }));

        expect(state.hasMissingNotice).toBe(false);
        expect(state.anchors.some((a) => a.href.includes('/downloads/sakhinidhi.apk'))).toBe(true);
        const diag = getPageDiagnostics(page);
        expect(diag.externalDownloadRequests).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F4.4: /download page targets /downloads/sakhinidhi.apk directly and shows missing-binary notice when absent', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        apkMode: 'missing'
      });
      try {
        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="apk-missing-notice"]', { timeout: 5000 });

        const domCheck = await page.evaluate(() => {
          const links = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href') || '');
          return {
            hasGithub404: links.some((h) => /github\.com\/.*releases\/download/i.test(h)),
            noticeText: document.querySelector('[data-testid="apk-missing-notice"]')?.innerText || ''
          };
        });

        expect(domCheck.hasGithub404).toBe(false);
        expect(domCheck.noticeText).toContain('/downloads/sakhinidhi.apk');
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F4.5: vercel.json has zero GitHub 404 redirects and serves /downloads/(.*) with Android APK Content-Type', () => {
      const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8'));
      expect(vercelCfg.redirects || []).toEqual([]);

      const downloadHeaderRule = (vercelCfg.headers || []).find((h) => h.source === '/downloads/(.*)');
      expect(downloadHeaderRule).toBeDefined();
      const contentTypeHeader = downloadHeaderRule.headers.find((h) => h.key.toLowerCase() === 'content-type');
      expect(contentTypeHeader?.value).toBe('application/vnd.android.package-archive');
    });
  });
});
