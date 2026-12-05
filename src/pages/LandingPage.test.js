import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import '../i18n/i18n.js';
import LandingPage, {
  LOCAL_APK_URL as LANDING_APK_URL,
  checkLocalApkAvailable as checkLandingApk
} from './LandingPage.jsx';
import DownloadPage, {
  LOCAL_APK_URL as DOWNLOAD_APK_URL,
  checkLocalApkAvailable as checkDownloadApk
} from './Download.jsx';

const rootDir = path.resolve(__dirname, '../..');

describe('M1: Web Landing Page, Mobile Scroll, Bundle & Direct APK Download', () => {
  it('targets /downloads/sakhinidhi.apk and rejects SPA HTML fallbacks, 404s, 0-byte responses, and network errors', async () => {
    expect(LANDING_APK_URL).toBe('/downloads/sakhinidhi.apk');
    expect(DOWNLOAD_APK_URL).toBe('/downloads/sakhinidhi.apk');

    const makeRes = (ok, headersMap = {}) => ({
      ok,
      headers: {
        get: (key) => headersMap[key.toLowerCase()] ?? null
      }
    });

    for (const probe of [checkLandingApk, checkDownloadApk]) {
      // Vite SPA fallback returns 200 text/html when file does not exist
      const htmlFallback = await probe(async (url, opts) => {
        expect(url).toBe('/downloads/sakhinidhi.apk');
        expect(opts.method).toBe('HEAD');
        return makeRes(true, { 'content-type': 'text/html; charset=utf-8', 'content-length': '1420' });
      });
      expect(htmlFallback).toBe(false);

      // XHTML fallback
      expect(await probe(async () => makeRes(true, { 'content-type': 'application/xhtml+xml' }))).toBe(false);

      // Missing 404
      expect(await probe(async () => makeRes(false, { 'content-type': 'application/octet-stream' }))).toBe(false);

      // Empty 0-byte binary
      expect(
        await probe(async () =>
          makeRes(true, { 'content-type': 'application/vnd.android.package-archive', 'content-length': '0' })
        )
      ).toBe(false);

      // Network failure
      expect(
        await probe(async () => {
          throw new Error('offline');
        })
      ).toBe(false);

      // Valid APK binary response
      expect(
        await probe(async () =>
          makeRes(true, {
            'content-type': 'application/vnd.android.package-archive',
            'content-length': '24512000'
          })
        )
      ).toBe(true);
    }
  });

  it('vercel.json has no GitHub APK redirects and preserves APK headers & SPA rewrites', () => {
    const vercelConfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
    expect(vercelConfig.redirects).toBeUndefined();
    const raw = JSON.stringify(vercelConfig);
    expect(raw).not.toContain('github.com/Arch-rival01/SakhiNidhi/releases');
    expect(vercelConfig.headers.some((h) => h.source === '/downloads/(.*)')).toBe(true);
    expect(vercelConfig.rewrites.some((r) => r.source === '/download')).toBe(true);
  });

  it('index.html restores pinch-to-zoom and text selection while preserving security headers', () => {
    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    expect(html).not.toContain('maximum-scale=1.0');
    expect(html).not.toContain('user-scalable=no');
    expect(html).not.toContain('select-none');
    expect(html).toContain('width=device-width, initial-scale=1.0, viewport-fit=cover');
    expect(html).toContain('Content-Security-Policy');
  });

  it('src/index.css removes dual mobile scroll lock and registers .lang-unr Devanagari font class', () => {
    const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('max-width: 100%');
    expect(css).not.toContain('overscroll-behavior-y: none');
    expect(css).not.toContain('touch-action: manipulation');
    expect(css).toContain('.lang-hi, .lang-ho, .lang-mun, .lang-unr');
  });

  it('App.jsx renders landing/download non-blocking, mounts top-level Toast, guards scroll lock, and forwards step', () => {
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
    expect(appSrc).toContain('export function getInitialRoute()');
    expect(appSrc).not.toMatch(/^import\s+.*from\s+['"]\.\/lib\/db['"]/m);
    expect(appSrc).not.toMatch(/^import\s+.*from\s+['"]\.\/lib\/sync['"]/m);
    expect(appSrc).toContain("lazy(() => import('./components/Toast'))");
    expect(appSrc).toContain('<Toast />');
    expect(appSrc).toContain("currentRoute === 'app' && Boolean(group)");
    expect(appSrc).toContain('opts?.step || 1');
    expect(appSrc).toContain('initialStep={meetingInitialStep}');
    expect(appSrc).toContain("if (newTab === 'bank')");
  });

  it('LandingPage.jsx, Download.jsx, and Toast.jsx avoid GitHub 404 URLs and eager heavy imports', () => {
    for (const rel of ['src/pages/LandingPage.jsx', 'src/pages/Download.jsx', 'src/components/Toast.jsx']) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      expect(content).not.toContain('github.com/Arch-rival01/SakhiNidhi/releases');
      expect(content).not.toContain("from 'framer-motion'");
      expect(content).not.toContain("from 'lucide-react'");
      expect(content).not.toMatch(/^import\s+.*from\s+['"]\.\.\/lib\/voice['"]/m);
    }
  });

  it('removes the landing browser demo while retaining APK download and direct /app routing', () => {
    const landingSrc = fs.readFileSync(path.join(rootDir, 'src/pages/LandingPage.jsx'), 'utf8');
    const downloadSrc = fs.readFileSync(path.join(rootDir, 'src/pages/Download.jsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');

    expect(landingSrc).not.toContain('Try Demo in Browser');
    expect(landingSrc).not.toContain('activePreviewTab');
    expect(landingSrc).not.toContain('mockAttendance');
    expect(landingSrc).not.toContain('onPreviewApp');
    expect(landingSrc).toContain('id="download-app"');
    expect(landingSrc).toContain('/downloads/sakhinidhi.apk');
    expect(downloadSrc).not.toContain('onPreviewApp');
    expect(appSrc).not.toContain('handlePreviewApp');
    expect(appSrc).toContain("path === '/app'");
  });

  it('DownloadPage triggers at most 1 download per click when apkAvailable === true and gates on click-time HEAD check', async () => {
    const { doc, win, container, anchorClicks, restore } = installMinimalDom();
    let headAvailable = true;
    let headCalls = 0;
    const origFetch = globalThis.fetch;

    globalThis.fetch = vi.fn(async (url, opts) => {
      expect(url).toBe('/downloads/sakhinidhi.apk');
      expect(opts?.method).toBe('HEAD');
      headCalls += 1;
      if (headAvailable) {
        return {
          ok: true,
          headers: {
            get: (k) => {
              const key = k.toLowerCase();
              if (key === 'content-type') return 'application/vnd.android.package-archive';
              if (key === 'content-length') return '15000000';
              return null;
            }
          }
        };
      }
      return {
        ok: true,
        headers: {
          get: (k) => (k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : '1200')
        }
      };
    });

    const root = createRoot(container);
    try {
      await flushRender(() => {
        root.render(React.createElement(DownloadPage));
      });
      // Wait for mount HEAD check to resolve and settle state
      await flushMicrotasks();

      expect(headCalls).toBe(1);

      const downloadBtn = findAllNodes(container, (n) =>
        (n.tagName === 'BUTTON' || n.tagName === 'A') &&
        getNodeText(n).includes('डाउनलोड')
      )[0];
      expect(downloadBtn).toBeDefined();
      expect(downloadBtn.tagName).toBe('BUTTON');
      expect(downloadBtn.attributes.type).toBe('button');

      // Single click when APK is present: exactly 1 programmatic <a download> click + 1 click-time HEAD check
      const firstClickEvt = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      await clickReactNode(downloadBtn, firstClickEvt);
      await flushMicrotasks();

      expect(headCalls).toBe(2);
      expect(firstClickEvt.defaultPrevented).toBe(true);
      expect(anchorClicks.length).toBe(1);
      expect(anchorClicks[0].href).toBe('/downloads/sakhinidhi.apk');
      expect(anchorClicks[0].download).toBe('SakhiNidhi.apk');

      // Stale-availability race: binary disappears after mount before next click
      headAvailable = false;
      const secondClickEvt = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      await clickReactNode(downloadBtn, secondClickEvt);
      await flushMicrotasks();

      expect(headCalls).toBe(3);
      expect(anchorClicks.length).toBe(1); // still 1: no second download triggered
      const alertNode = findAllNodes(container, (n) => n.attributes?.['data-testid'] === 'apk-missing-notice')[0];
      expect(alertNode).toBeDefined();
    } finally {
      await flushRender(() => {
        root.unmount();
      });
      globalThis.fetch = origFetch;
      restore();
      void doc;
      void win;
    }
  });

  it('LandingPage scrolls #apk-missing-notice into view when out of viewport on mobile sticky-header click at scrollY === 0', async () => {
    const { container, scrollIntoViewCalls, setNextRectForId, restore } = installMinimalDom({
      scrollY: 0,
      innerHeight: 812
    });
    const origFetch = globalThis.fetch;

    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      headers: {
        get: (k) => (k.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : '1200')
      }
    }));

    setNextRectForId('apk-missing-notice', { top: 825, bottom: 960, left: 16, right: 359 });

    const root = createRoot(container);
    try {
      await flushRender(() => {
        root.render(React.createElement(LandingPage, { onOpenBankSecret: vi.fn() }));
      });
      await flushMicrotasks();

      // Header sticky button: "डाउनलोड APK"
      const stickyApkBtn = findAllNodes(
        container,
        (n) => n.tagName === 'BUTTON' && getNodeText(n).includes('डाउनलोड APK')
      )[0];
      expect(stickyApkBtn).toBeDefined();

      await clickReactNode(stickyApkBtn);
      await flushMicrotasks();

      const noticeNode = findAllNodes(container, (n) => n.attributes?.id === 'apk-missing-notice')[0];
      expect(noticeNode).toBeDefined();
      expect(scrollIntoViewCalls.length).toBe(1);
      expect(scrollIntoViewCalls[0].id).toBe('apk-missing-notice');
      expect(scrollIntoViewCalls[0].opts).toEqual({ behavior: 'smooth', block: 'center' });

      // If notice is already clearly within [64, innerHeight], clicking again should not jump scroll
      setNextRectForId('apk-missing-notice', { top: 180, bottom: 360, left: 16, right: 359 });
      await clickReactNode(stickyApkBtn);
      await flushMicrotasks();
      expect(scrollIntoViewCalls.length).toBe(1);
    } finally {
      await flushRender(() => {
        root.unmount();
      });
      globalThis.fetch = origFetch;
      restore();
    }
  });
});

function flushMicrotasks() {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

async function flushRender(fn) {
  await act(async () => {
    fn();
  });
}

function getNodeText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node.nodeValue || '';
  return (node.childNodes || []).map(getNodeText).join('');
}

function findAllNodes(node, predicate, out = []) {
  if (!node) return out;
  if (predicate(node)) out.push(node);
  for (const child of node.childNodes || []) {
    findAllNodes(child, predicate, out);
  }
  return out;
}

async function clickReactNode(node, evtOverrides = {}) {
  const reactPropsKey = Object.keys(node).find((k) => k.startsWith('__reactProps$'));
  const reactProps = reactPropsKey ? node[reactPropsKey] : null;
  await act(async () => {
    if (reactProps && typeof reactProps.onClick === 'function') {
      await reactProps.onClick(evtOverrides);
    } else {
      node.click();
    }
  });
}

function installMinimalDom({ scrollY = 0, innerHeight = 812 } = {}) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNode = globalThis.Node;
  const prevHTMLElement = globalThis.HTMLElement;
  const prevRAF = globalThis.requestAnimationFrame;
  const prevCAF = globalThis.cancelAnimationFrame;
  const prevActEnv = globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const anchorClicks = [];
  const scrollIntoViewCalls = [];
  const customRects = new Map();

  class MiniNode {
    constructor(nodeType, nodeName) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.childNodes = [];
      this.parentNode = null;
      this.ownerDocument = null;
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] || null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
    }
    appendChild(child) {
      return this.insertBefore(child, null);
    }
    insertBefore(child, refNode) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!refNode) {
        this.childNodes.push(child);
      } else {
        const idx = this.childNodes.indexOf(refNode);
        if (idx === -1) this.childNodes.push(child);
        else this.childNodes.splice(idx, 0, child);
      }
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
  }

  class MiniText extends MiniNode {
    constructor(text, doc) {
      super(3, '#text');
      this.nodeValue = String(text);
      this.ownerDocument = doc;
    }
    set textContent(v) {
      this.nodeValue = String(v ?? '');
    }
    get textContent() {
      return this.nodeValue;
    }
  }

  class MiniComment extends MiniNode {
    constructor(text, doc) {
      super(8, '#comment');
      this.nodeValue = String(text);
      this.ownerDocument = doc;
    }
  }

  class MiniElement extends MiniNode {
    constructor(tagName, doc) {
      const upper = tagName.toUpperCase();
      super(1, upper);
      this.tagName = upper;
      this.attributes = {};
      this.style = {};
      this.listeners = new Map();
      this.ownerDocument = doc;
      this.href = '';
      this.download = '';
      this.classList = {
        _set: new Set(),
        add: (...cls) => cls.forEach((c) => this.classList._set.add(c)),
        remove: (...cls) => cls.forEach((c) => this.classList._set.delete(c)),
        contains: (c) => this.classList._set.has(c)
      };
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'href') this.href = String(v);
      if (k === 'download') this.download = String(v);
    }
    getAttribute(k) {
      return this.attributes[k] ?? null;
    }
    removeAttribute(k) {
      delete this.attributes[k];
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      if (!this.listeners.has(type)) return;
      this.listeners.set(type, this.listeners.get(type).filter((h) => h !== fn));
    }
    dispatchEvent(evt) {
      const list = this.listeners.get(evt?.type) || [];
      for (const h of list) h(evt);
      return true;
    }
    set textContent(v) {
      this.childNodes = [];
      if (v !== '' && v !== null && v !== undefined) {
        this.appendChild(new MiniText(v, this.ownerDocument));
      }
    }
    get textContent() {
      return getNodeText(this);
    }
    getBoundingClientRect() {
      const id = this.attributes.id;
      if (id && customRects.has(id)) return customRects.get(id);
      return { top: 0, bottom: 0, left: 0, right: 0, width: 100, height: 40 };
    }
    scrollIntoView(opts) {
      scrollIntoViewCalls.push({ id: this.attributes.id || null, opts });
    }
    click() {
      if (this.tagName === 'A') {
        anchorClicks.push({
          href: this.href || this.getAttribute('href'),
          download: this.download || this.getAttribute('download')
        });
      }
    }
  }

  const doc = {
    nodeType: 9,
    referrer: '',
    activeElement: null,
    defaultView: null,
    createElement: (tag) => new MiniElement(tag, doc),
    createElementNS: (_ns, tag) => new MiniElement(tag, doc),
    createTextNode: (text) => new MiniText(text, doc),
    createComment: (text) => new MiniComment(text, doc),
    createDocumentFragment: () => new MiniNode(11, '#document-fragment'),
    getElementById: (id) => findAllNodes(doc.body, (n) => n.attributes?.id === id)[0] || null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  doc.documentElement = new MiniElement('html', doc);
  doc.head = new MiniElement('head', doc);
  doc.body = new MiniElement('body', doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  const container = new MiniElement('div', doc);
  container.setAttribute('id', 'root');
  doc.body.appendChild(container);

  class MiniHTMLIFrameElement extends MiniElement {}

  const win = {
    ...(prevWin || {}),
    document: doc,
    HTMLIFrameElement: MiniHTMLIFrameElement,
    location: prevWin?.location || { origin: 'http://localhost:5173', href: 'http://localhost:5173/download', pathname: '/download', search: '' },
    scrollY,
    innerHeight,
    addEventListener: prevWin?.addEventListener || vi.fn(),
    removeEventListener: prevWin?.removeEventListener || vi.fn(),
    dispatchEvent: prevWin?.dispatchEvent || vi.fn()
  };
  doc.defaultView = win;

  globalThis.document = doc;
  globalThis.window = win;
  globalThis.Node = MiniNode;
  globalThis.HTMLElement = MiniElement;
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  return {
    doc,
    win,
    container,
    anchorClicks,
    scrollIntoViewCalls,
    setNextRectForId: (id, rect) => customRects.set(id, rect),
    restore: () => {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
      globalThis.Node = prevNode;
      globalThis.HTMLElement = prevHTMLElement;
      globalThis.requestAnimationFrame = prevRAF;
      globalThis.cancelAnimationFrame = prevCAF;
      globalThis.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    }
  };
}
