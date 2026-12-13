import 'fake-indexeddb/auto';
import { vi, beforeEach, afterEach } from 'vitest';
import { resetMockDatabase } from './mocks/expo-sqlite.mock.js';
import { clearMockStore } from './mocks/expo-secure-store.mock.js';
import { resetSupabaseMock } from './mocks/supabase.mock.js';

vi.stubEnv('VITE_SUPABASE_URL', 'https://test-project.supabase.co');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://test-project.supabase.co');
vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');

vi.mock('@supabase/supabase-js', async () => {
  const mock = await import('./mocks/supabase.mock.js');
  return { createClient: mock.createClient };
});

vi.mock('../mobile/src/services/supabase.js', async () => {
  const mock = await import('./mocks/supabase.mock.js');
  return { supabase: mock.createClient(), isSupabaseConfigured: true };
});

// 1. Polyfill window, document, and navigator for node environment if missing
if (typeof globalThis.window === 'undefined') {
  globalThis.window = globalThis;
}

if (!globalThis.window.location) {
  globalThis.window.location = {
    origin: 'http://localhost:5173',
    href: 'http://localhost:5173/',
    search: '',
    pathname: '/'
  };
}

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    referrer: '',
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      href: '',
      download: '',
      click: vi.fn(),
      setAttribute: vi.fn(),
      style: {}
    }),
    body: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      classList: {
        add: vi.fn(),
        remove: vi.fn(),
        contains: vi.fn()
      }
    }
  };
}

if (!globalThis.navigator) {
  globalThis.navigator = {
    onLine: true,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) SakhiNidhiTest/1.0'
  };
}

// 2. Storage Polyfill
if (!globalThis.localStorage || typeof globalThis.localStorage.clear !== 'function') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(String(key)) ?? null,
    setItem: (key, val) => store.set(String(key), String(val)),
    removeItem: (key) => store.delete(String(key)),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] || null
  };
}

if (!globalThis.sessionStorage || typeof globalThis.sessionStorage.clear !== 'function') {
  const sessionStore = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => sessionStore.get(String(key)) ?? null,
    setItem: (key, val) => sessionStore.set(String(key), String(val)),
    removeItem: (key) => sessionStore.delete(String(key)),
    clear: () => sessionStore.clear(),
    get length() { return sessionStore.size; },
    key: (i) => Array.from(sessionStore.keys())[i] || null
  };
}

// 3. AudioContext & Web Audio API Mock
class MockAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
  }
  createBuffer(channels, length, sampleRate) {
    return { channels, length, sampleRate, getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    return {
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    };
  }
  createOscillator() {
    return {
      type: 'sine',
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn()
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    };
  }
  createGain() {
    return {
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn()
      },
      connect: vi.fn()
    };
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}

globalThis.AudioContext = MockAudioContext;
globalThis.webkitAudioContext = MockAudioContext;
if (globalThis.window) {
  globalThis.window.AudioContext = MockAudioContext;
  globalThis.window.webkitAudioContext = MockAudioContext;
}

// 4. HTML5 Audio Mock
class MockAudio {
  constructor(src) {
    this.src = src;
    this.volume = 1.0;
  }
  play() {
    return Promise.resolve();
  }
  pause() {}
  load() {}
}
globalThis.Audio = MockAudio;
if (globalThis.window) {
  globalThis.window.Audio = MockAudio;
}

// 5. SpeechSynthesis & Utterance Mock
class MockSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text || '';
    this.lang = 'hi-IN';
    this.pitch = 1.0;
    this.rate = 1.0;
    this.voice = null;
    this.onend = null;
    this.onerror = null;
  }
}

const mockSpeechSynthesis = {
  speaking: false,
  pending: false,
  paused: false,
  onvoiceschanged: null,
  getVoices: vi.fn().mockReturnValue([
    { name: 'Google Hindi', lang: 'hi-IN', default: true },
    { name: 'Google English (India)', lang: 'en-IN', default: false }
  ]),
  speak: vi.fn().mockImplementation((utterance) => {
    if (utterance && utterance.onend) {
      setTimeout(() => {
        try { utterance.onend(); } catch {}
      }, 10);
    }
  }),
  cancel: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn()
};

globalThis.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
globalThis.speechSynthesis = mockSpeechSynthesis;
if (globalThis.window) {
  globalThis.window.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
  globalThis.window.speechSynthesis = mockSpeechSynthesis;
}

// 6. Canvas 2D Context Mock
const mock2DContext = {
  fillRect: vi.fn(),
  clearRect: vi.fn(),
  getImageData: vi.fn().mockReturnValue({ data: new Uint8ClampedArray(4) }),
  putImageData: vi.fn(),
  createImageData: vi.fn().mockReturnValue({ data: new Uint8ClampedArray(4) }),
  setTransform: vi.fn(),
  drawImage: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  fill: vi.fn(),
  arc: vi.fn(),
  closePath: vi.fn(),
  scale: vi.fn(),
  rotate: vi.fn(),
  translate: vi.fn()
};

if (typeof globalThis.HTMLCanvasElement === 'undefined') {
  globalThis.HTMLCanvasElement = class MockCanvas {
    getContext() {
      return mock2DContext;
    }
    toDataURL() {
      return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    }
  };
} else {
  globalThis.HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(mock2DContext);
  globalThis.HTMLCanvasElement.prototype.toDataURL = vi.fn().mockReturnValue('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
}

// 7. matchMedia Mock
globalThis.matchMedia = globalThis.matchMedia || vi.fn().mockImplementation(query => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn()
}));

// 8. URL.createObjectURL & revokeObjectURL
if (!globalThis.URL) {
  globalThis.URL = {};
}
globalThis.URL.createObjectURL = globalThis.URL.createObjectURL || vi.fn().mockReturnValue('blob:mock-url');
globalThis.URL.revokeObjectURL = globalThis.URL.revokeObjectURL || vi.fn();

// 9. Event Listener polyfills for window
if (globalThis.window) {
  const windowListeners = new Map();
  globalThis.window.addEventListener = vi.fn().mockImplementation((event, handler) => {
    if (!windowListeners.has(event)) windowListeners.set(event, []);
    windowListeners.get(event).push(handler);
  });
  globalThis.window.removeEventListener = vi.fn().mockImplementation((event, handler) => {
    if (!windowListeners.has(event)) return;
    const list = windowListeners.get(event).filter(h => h !== handler);
    windowListeners.set(event, list);
  });
  globalThis.window.dispatchEvent = vi.fn().mockImplementation((event) => {
    const handlers = windowListeners.get(event.type) || [];
    handlers.forEach(h => h(event));
    return true;
  });
}

// 10. Native Mobile Mocks (expo-sqlite, expo-secure-store, expo-av, expo-speech, react-native)
// Resolved through the test-mode aliases in vite.config.js so packages that
// only exist under mobile/node_modules are still mocked.

const cleanupAllState = () => {
  if (globalThis.localStorage && typeof globalThis.localStorage.clear === 'function') {
    globalThis.localStorage.clear();
  }
  if (globalThis.sessionStorage && typeof globalThis.sessionStorage.clear === 'function') {
    globalThis.sessionStorage.clear();
  }
  resetMockDatabase();
  clearMockStore();
  resetSupabaseMock();
};

beforeEach(() => {
  cleanupAllState();
});

afterEach(() => {
  cleanupAllState();
});


