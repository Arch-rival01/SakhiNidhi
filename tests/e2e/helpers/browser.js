import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
export const APP_ORIGIN = 'http://localhost:4173';

const browserTempDirs = new WeakMap();
const pageDiagnosticsMap = new WeakMap();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.apk': 'application/vnd.android.package-archive',
  '.txt': 'text/plain; charset=utf-8'
};

const SYNTHETIC_APK_BYTES = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]),
  Buffer.from('AndroidManifest.xml-sakhinidhi-e2e-synthetic-apk')
]);

export function resolveChromeExecutable() {
  const envPath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const chromeCandidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
      : null,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);

  for (const candidate of chromeCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const edgeFallbacks = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const edgePath of edgeFallbacks) {
    if (fs.existsSync(edgePath)) {
      return edgePath;
    }
  }

  throw new Error(
    'No Chrome executable found. Set CHROME_PATH or install Google Chrome at a standard location.'
  );
}

export async function launchBrowser(options = {}) {
  const executablePath = options.executablePath || resolveChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sakhinidhi-e2e-chrome-'));

  const browser = await puppeteer.launch({
    executablePath,
    headless: options.headless !== undefined ? options.headless : true,
    pipe: true,
    userDataDir,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      ...(options.args || [])
    ]
  });

  browserTempDirs.set(browser, userDataDir);
  return browser;
}

export async function closeBrowser(browser) {
  if (!browser) return;
  const userDataDir = browserTempDirs.get(browser);
  try {
    await browser.close();
  } catch {
    // Ignore close errors during teardown
  }
  if (userDataDir) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  }
}

export function collectPageErrors(page) {
  const existing = pageDiagnosticsMap.get(page);
  if (existing && existing.errorCollector) {
    return existing.errorCollector;
  }

  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err?.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  const collector = {
    pageErrors,
    consoleErrors,
    clear() {
      pageErrors.length = 0;
      consoleErrors.length = 0;
    }
  };

  const state = existing || {};
  state.errorCollector = collector;
  pageDiagnosticsMap.set(page, state);
  return collector;
}

export async function installMockSpeechRecognition(page) {
  await page.evaluateOnNewDocument(() => {
    const utterances = [];
    const instances = [];
    window.__spokenUtterances = utterances;
    window.__voiceInstances = instances;

    class MockSpeechRecognition {
      constructor() {
        this.lang = 'hi-IN';
        this.continuous = false;
        this.interimResults = false;
        this.maxAlternatives = 1;
        this.onstart = null;
        this.onresult = null;
        this.onerror = null;
        this.onend = null;
        this._started = false;
        instances.push(this);
      }

      start() {
        this._started = true;
        if (typeof this.onstart === 'function') {
          try {
            this.onstart({ type: 'start' });
          } catch {
            // ignore
          }
        }
      }

      stop() {
        this._started = false;
        if (typeof this.onend === 'function') {
          try {
            this.onend({ type: 'end' });
          } catch {
            // ignore
          }
        }
      }

      abort() {
        this.stop();
      }
    }

    window.SpeechRecognition = MockSpeechRecognition;
    window.webkitSpeechRecognition = MockSpeechRecognition;

    window.__triggerVoiceTranscript = (transcript, opts = {}) => {
      const isFinal = opts.isFinal !== undefined ? opts.isFinal : true;
      const confidence = opts.confidence !== undefined ? opts.confidence : 0.95;
      const active =
        [...instances].reverse().find((inst) => inst._started && typeof inst.onresult === 'function') ||
        [...instances].reverse().find((inst) => typeof inst.onresult === 'function');
      if (!active) return false;

      const alt = { transcript: String(transcript ?? ''), confidence };
      const resultItem = {
        0: alt,
        length: 1,
        isFinal,
        item: (idx) => (idx === 0 ? alt : undefined)
      };
      const event = {
        resultIndex: 0,
        results: {
          0: resultItem,
          length: 1,
          item: (idx) => (idx === 0 ? resultItem : undefined)
        }
      };

      active.onresult(event);
      if (isFinal && !active.continuous && typeof active.onend === 'function') {
        active._started = false;
        active.onend({ type: 'end' });
      }
      return true;
    };

    class MockSpeechSynthesisUtterance {
      constructor(text = '') {
        this.text = text;
        this.lang = 'hi-IN';
        this.rate = 1;
        this.pitch = 1;
        this.volume = 1;
        this.voice = null;
        this.onend = null;
        this.onerror = null;
      }
    }

    if (typeof window.SpeechSynthesisUtterance === 'undefined') {
      window.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
    }

    const mockSynth = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [
        { name: 'Google Hindi', lang: 'hi-IN', default: true },
        { name: 'Google English (India)', lang: 'en-IN', default: false }
      ],
      speak: (utterance) => {
        utterances.push({
          text: utterance?.text || String(utterance || ''),
          lang: utterance?.lang || 'hi-IN',
          timestamp: Date.now()
        });
        if (utterance && typeof utterance.onend === 'function') {
          setTimeout(() => {
            try {
              utterance.onend();
            } catch {
              // ignore
            }
          }, 5);
        }
      },
      cancel: () => {},
      pause: () => {},
      resume: () => {}
    };

    try {
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        writable: true,
        value: mockSynth
      });
    } catch {
      if (window.speechSynthesis && typeof window.speechSynthesis.speak === 'function') {
        const origSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
        window.speechSynthesis.speak = (utterance) => {
          utterances.push({
            text: utterance?.text || String(utterance || ''),
            lang: utterance?.lang || 'hi-IN',
            timestamp: Date.now()
          });
          try {
            origSpeak(utterance);
          } catch {
            // ignore
          }
        };
      }
    }
  });
}

function safeRespond(request, response) {
  try {
    return request.respond(response);
  } catch {
    return Promise.resolve();
  }
}

function safeAbort(request, errorCode = 'failed') {
  try {
    return request.abort(errorCode);
  } catch {
    return Promise.resolve();
  }
}

function safeContinue(request) {
  try {
    return request.continue();
  } catch {
    return Promise.resolve();
  }
}

export async function createAppPage(browser, options = {}) {
  const distIndexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(distIndexPath)) {
    throw new Error('dist/index.html missing — run npm run build first');
  }

  const {
    viewport = { width: 375, height: 812, isMobile: true, hasTouch: true },
    apkMode = 'missing',
    syncMode = 'offline',
    syncDelayMs = 5000,
    mockVoice = true,
    onApkRequest = null
  } = options;

  const page = await browser.newPage();

  const normalizedViewport = {
    width: viewport.width || 375,
    height: viewport.height || 812,
    isMobile: viewport.isMobile !== undefined ? viewport.isMobile : (viewport.width || 375) < 768,
    hasTouch: viewport.hasTouch !== undefined ? viewport.hasTouch : (viewport.width || 375) < 768
  };
  await page.setViewport(normalizedViewport);

  const apkRequests = [];
  const externalRequests = [];
  const externalDownloadRequests = [];
  const syncRequests = [];
  const errorCollector = collectPageErrors(page);

  if (mockVoice) {
    await installMockSpeechRecognition(page);
  }

  await page.setRequestInterception(true);

  page.on('request', async (request) => {
    const url = request.url();
    const method = request.method();
    const resourceType = request.resourceType();

    if (url.startsWith('data:') || url.startsWith('blob:')) {
      await safeContinue(request);
      return;
    }

    const isLocalApp = url.startsWith(APP_ORIGIN);
    const isSyncBackend =
      url.includes('/api/sync') ||
      url.includes('sakhinidhi-backend.onrender.com') ||
      url.includes('supabase.co');

    if (isSyncBackend) {
      syncRequests.push({ method, url });
      if (syncMode === 'offline') {
        await safeAbort(request, 'failed');
        return;
      }
      if (syncMode === 'slow') {
        setTimeout(() => {
          if (!page.isClosed()) {
            safeRespond(request, {
              status: 200,
              contentType: 'application/json; charset=utf-8',
              body: JSON.stringify({ ok: true, rows: [] })
            });
          }
        }, syncDelayMs);
        return;
      }
      await safeRespond(request, {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ ok: true, rows: [] })
      });
      return;
    }

    if (!isLocalApp) {
      const extRecord = { method, url, resourceType };
      externalRequests.push(extRecord);
      if (/github\.com|releases\/download|\.apk(?:$|\?)/i.test(url)) {
        externalDownloadRequests.push(extRecord);
      }
      if (url.includes('fonts.googleapis.com')) {
        await safeRespond(request, {
          status: 200,
          contentType: 'text/css; charset=utf-8',
          body: ''
        });
        return;
      }
      if (url.includes('fonts.gstatic.com') || resourceType === 'font') {
        await safeAbort(request, 'aborted');
        return;
      }
      await safeAbort(request, 'blockedbyclient');
      return;
    }

    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(url).pathname);
    } catch {
      pathname = '/';
    }

    if (pathname === '/downloads/sakhinidhi.apk' || pathname.startsWith('/downloads/')) {
      const reqRecord = { method, url, pathname, headers: request.headers() };
      apkRequests.push(reqRecord);
      if (typeof onApkRequest === 'function') {
        onApkRequest(reqRecord);
      }

      if (apkMode === 'valid') {
        await safeRespond(request, {
          status: 200,
          contentType: 'application/vnd.android.package-archive',
          headers: {
            'Content-Length': String(SYNTHETIC_APK_BYTES.length),
            'Content-Disposition': 'attachment; filename="sakhinidhi.apk"'
          },
          body: method === 'HEAD' ? '' : SYNTHETIC_APK_BYTES
        });
        return;
      }

      if (apkMode === 'html-fallback') {
        const indexHtml = fs.readFileSync(distIndexPath);
        await safeRespond(request, {
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: method === 'HEAD' ? '' : indexHtml
        });
        return;
      }

      if (apkMode === 'disk') {
        const diskCandidates = [
          path.join(DIST_DIR, pathname.replace(/^\/+/, '')),
          path.join(PUBLIC_DIR, pathname.replace(/^\/+/, ''))
        ];
        const found = diskCandidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
        if (found) {
          const data = fs.readFileSync(found);
          await safeRespond(request, {
            status: 200,
            contentType: 'application/vnd.android.package-archive',
            headers: { 'Content-Length': String(data.length) },
            body: method === 'HEAD' ? '' : data
          });
          return;
        }
      }

      await safeRespond(request, {
        status: 404,
        contentType: 'text/html; charset=utf-8',
        body: method === 'HEAD' ? '' : '<!doctype html><html><body>404 Not Found</body></html>'
      });
      return;
    }

    if (pathname.startsWith('/api/')) {
      await safeRespond(request, {
        status: 404,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ error: 'Not found' })
      });
      return;
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidatePath = path.resolve(DIST_DIR, relPath);
    const isInsideDist = candidatePath.startsWith(DIST_DIR);

    if (isInsideDist && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      const ext = path.extname(candidatePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const body = fs.readFileSync(candidatePath);
      await safeRespond(request, {
        status: 200,
        contentType,
        body: method === 'HEAD' ? '' : body
      });
      return;
    }

    // SPA routes (/, /download, /app, /bank/*) fall back to dist/index.html
    const ext = path.extname(pathname);
    if (!ext || pathname === '/' || pathname === '/download' || pathname === '/app' || pathname.startsWith('/bank')) {
      const html = fs.readFileSync(distIndexPath);
      await safeRespond(request, {
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: method === 'HEAD' ? '' : html
      });
      return;
    }

    await safeRespond(request, {
      status: 404,
      contentType: 'text/plain; charset=utf-8',
      body: 'Not found'
    });
  });

  const state = {
    apkRequests,
    externalRequests,
    externalDownloadRequests,
    syncRequests,
    errorCollector
  };
  pageDiagnosticsMap.set(page, state);
  page.__e2e = state;

  return page;
}

export function getPageDiagnostics(page) {
  return pageDiagnosticsMap.get(page) || page.__e2e || {
    apkRequests: [],
    externalRequests: [],
    externalDownloadRequests: [],
    syncRequests: [],
    errorCollector: { pageErrors: [], consoleErrors: [] }
  };
}

export async function assertNoHorizontalOverflow(page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body ? document.body.scrollWidth : 0
  }));

  if (metrics.scrollWidth > metrics.clientWidth) {
    throw new Error(
      `Horizontal overflow detected: scrollWidth (${metrics.scrollWidth}) > clientWidth (${metrics.clientWidth})`
    );
  }
  return metrics;
}

export async function assertSingleFingerVerticalScroll(page) {
  const preCheck = await page.evaluate(() => {
    const metaEl = document.querySelector('meta[name="viewport"]');
    const viewportMeta = metaEl ? metaEl.getAttribute('content') || '' : '';
    const htmlStyle = getComputedStyle(document.documentElement);
    const bodyStyle = document.body ? getComputedStyle(document.body) : { overflowY: '', touchAction: '' };
    return {
      viewportMeta,
      htmlOverflowY: htmlStyle.overflowY,
      bodyOverflowY: bodyStyle.overflowY,
      htmlTouchAction: htmlStyle.touchAction,
      bodyTouchAction: bodyStyle.touchAction,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
      initialScrollY: window.scrollY
    };
  });

  const lowerMeta = preCheck.viewportMeta.toLowerCase();
  if (lowerMeta.includes('user-scalable=no') || /maximum-scale\s*=\s*1(\.0+)?(?:\D|$)/.test(lowerMeta)) {
    throw new Error(`Viewport meta locks mobile zoom/scroll: "${preCheck.viewportMeta}"`);
  }
  if (preCheck.htmlOverflowY === 'hidden' || preCheck.bodyOverflowY === 'hidden') {
    throw new Error(
      `Vertical scroll locked via overflow-y: hidden (html=${preCheck.htmlOverflowY}, body=${preCheck.bodyOverflowY})`
    );
  }
  if (preCheck.htmlTouchAction === 'none' || preCheck.bodyTouchAction === 'none') {
    throw new Error(
      `Touch scroll locked via touch-action: none (html=${preCheck.htmlTouchAction}, body=${preCheck.bodyTouchAction})`
    );
  }

  let scrolledY = preCheck.initialScrollY;
  if (preCheck.scrollHeight > preCheck.clientHeight) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(100, 300);
    await page.mouse.wheel({ deltaY: 320 });
    await new Promise((r) => setTimeout(r, 80));
    scrolledY = await page.evaluate(() => window.scrollY);

    if (scrolledY <= 0) {
      await page.evaluate(() => {
        window.scrollBy(0, 260);
      });
      await new Promise((r) => setTimeout(r, 50));
      scrolledY = await page.evaluate(() => window.scrollY);
    }

    if (scrolledY <= 0) {
      throw new Error(
        `Single-finger vertical scroll failed: scrollY stayed at ${scrolledY} (scrollHeight=${preCheck.scrollHeight}, clientHeight=${preCheck.clientHeight})`
      );
    }
  }

  return {
    ...preCheck,
    scrollY: scrolledY
  };
}

export async function assertNoOverlappingElements(page, selectorOrArray = 'header a, header button') {
  const selectors = Array.isArray(selectorOrArray) ? selectorOrArray : [selectorOrArray];
  const result = await page.evaluate((selList) => {
    const seen = new Set();
    const visible = [];

    for (const sel of selList) {
      const nodes = document.querySelectorAll(sel);
      for (const el of nodes) {
        if (seen.has(el)) continue;
        seen.add(el);
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        visible.push({
          el,
          label: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 40),
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        });
      }
    }

    const vw = window.innerWidth;
    const clipped = [];
    const overlaps = [];

    for (const item of visible) {
      if (item.left < -1 || item.right > vw + 1) {
        clipped.push({
          label: item.label,
          left: Math.round(item.left),
          right: Math.round(item.right),
          viewportWidth: vw
        });
      }
    }

    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i];
        const b = visible[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 2 && overlapY > 2) {
          overlaps.push({
            a: a.label,
            b: b.label,
            overlapX: Math.round(overlapX),
            overlapY: Math.round(overlapY)
          });
        }
      }
    }

    return {
      checkedCount: visible.length,
      clipped,
      overlaps,
      elements: visible.map(({ label, left, right, top, bottom, width, height }) => ({
        label,
        left,
        right,
        top,
        bottom,
        width,
        height
      }))
    };
  }, selectors);

  if (result.clipped.length > 0) {
    throw new Error(`Viewport clipping detected: ${JSON.stringify(result.clipped)}`);
  }
  if (result.overlaps.length > 0) {
    throw new Error(`Overlapping elements detected: ${JSON.stringify(result.overlaps)}`);
  }
  return result;
}
