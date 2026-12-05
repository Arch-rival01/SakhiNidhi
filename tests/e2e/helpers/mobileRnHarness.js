import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as vite from 'vite';
import * as i18nextModule from 'i18next';
import * as sqliteMock from '../../mocks/expo-sqlite.mock.js';
import * as secureStoreMock from '../../mocks/expo-secure-store.mock.js';
import * as avMock from '../../mocks/expo-av.mock.js';
import * as mobileDbModule from '../../../mobile/src/services/db.js';
import * as mobileFinanceModule from '../../../mobile/src/services/finance.js';
import * as mobileSecureStorageModule from '../../../mobile/src/services/secureStorage.js';
import * as mobileSyncModule from '../../../mobile/src/services/sync.js';
import * as mobileAudioModule from '../../../mobile/src/services/audio.js';
import { enhanceMobileDbForE2E, resolveMobilePath } from './mobileE2eHelper.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
export const MOBILE_ROOT = path.join(ROOT_DIR, 'mobile');
export const MOBILE_SRC_DIR = path.join(MOBILE_ROOT, 'src');

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const wrappedMobileDbModule = {
  ...mobileDbModule,
  async getDatabase() {
    const db = await mobileDbModule.getDatabase();
    return enhanceMobileDbForE2E(db);
  }
};

const NATIVE_SHARED_MODULES = new Map([
  [path.normalize(path.join(MOBILE_SRC_DIR, 'services', 'db.js')).toLowerCase(), wrappedMobileDbModule],
  [path.normalize(path.join(MOBILE_SRC_DIR, 'services', 'finance.js')).toLowerCase(), mobileFinanceModule],
  [path.normalize(path.join(MOBILE_SRC_DIR, 'services', 'secureStorage.js')).toLowerCase(), mobileSecureStorageModule],
  [path.normalize(path.join(MOBILE_SRC_DIR, 'services', 'sync.js')).toLowerCase(), mobileSyncModule],
  [path.normalize(path.join(MOBILE_SRC_DIR, 'services', 'audio.js')).toLowerCase(), mobileAudioModule]
]);

const FRAGMENT_SYMBOL = Symbol.for('sakhinidhi.rn.fragment');
const MEMO_SYMBOL = Symbol.for('sakhinidhi.rn.memo');
const FORWARD_REF_SYMBOL = Symbol.for('sakhinidhi.rn.forwardRef');
const CONTEXT_PROVIDER_SYMBOL = Symbol.for('sakhinidhi.rn.contextProvider');

function depsAreEqual(prevDeps, nextDeps) {
  if (!prevDeps || !nextDeps) return false;
  if (prevDeps.length !== nextDeps.length) return false;
  for (let i = 0; i < prevDeps.length; i++) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return false;
  }
  return true;
}

function shallowEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function normalizeChildren(children) {
  const flat = [];
  const pushItem = (item) => {
    if (item === null || item === undefined || typeof item === 'boolean') return;
    if (Array.isArray(item)) {
      for (const sub of item) pushItem(sub);
    } else {
      flat.push(item);
    }
  };
  pushItem(children);
  return flat;
}

function createElement(type, rawProps, ...restChildren) {
  const props = rawProps ? { ...rawProps } : {};
  let childrenSource = restChildren;
  if (childrenSource.length === 0 && props.children !== undefined) {
    childrenSource = [props.children];
  }
  const normalized = normalizeChildren(childrenSource);
  if (normalized.length === 1) {
    props.children = normalized[0];
  } else if (normalized.length > 1) {
    props.children = normalized;
  } else if (restChildren.length > 0) {
    delete props.children;
  }
  return {
    $$typeof: Symbol.for('sakhinidhi.rn.element'),
    type,
    key: props.key ?? null,
    props
  };
}

function jsxRuntime(type, rawProps, key) {
  const props = rawProps ? { ...rawProps } : {};
  if (key !== undefined && key !== null) {
    props.key = key;
  }
  return {
    $$typeof: Symbol.for('sakhinidhi.rn.element'),
    type,
    key: key ?? props.key ?? null,
    props
  };
}

function createReactRuntime() {
  let activeRuntime = null;

  function getCurrentInstance() {
    if (!activeRuntime || !activeRuntime.currentInstance) {
      throw new Error('React hooks can only be called inside a mounted component render.');
    }
    return activeRuntime.currentInstance;
  }

  const ReactObj = {
    Fragment: FRAGMENT_SYMBOL,
    createElement,
    cloneElement(el, extraProps, ...children) {
      if (!el || typeof el !== 'object') return el;
      const nextProps = { ...(el.props || {}), ...(extraProps || {}) };
      if (children.length > 0) {
        const norm = normalizeChildren(children);
        nextProps.children = norm.length === 1 ? norm[0] : norm;
      }
      return { ...el, key: extraProps?.key ?? el.key, props: nextProps };
    },
    isValidElement(el) {
      return Boolean(el && typeof el === 'object' && el.type !== undefined);
    },
    Children: {
      toArray(children) {
        return normalizeChildren(children);
      },
      map(children, fn) {
        return normalizeChildren(children).map(fn);
      },
      forEach(children, fn) {
        normalizeChildren(children).forEach(fn);
      },
      count(children) {
        return normalizeChildren(children).length;
      }
    },
    memo(Component, areEqual = shallowEqual) {
      return {
        $$typeof: MEMO_SYMBOL,
        type: Component,
        compare: areEqual
      };
    },
    forwardRef(render) {
      return {
        $$typeof: FORWARD_REF_SYMBOL,
        render
      };
    },
    createContext(defaultValue) {
      const ctx = {
        _defaultValue: defaultValue,
        Provider: null,
        Consumer: null
      };
      ctx.Provider = {
        $$typeof: CONTEXT_PROVIDER_SYMBOL,
        _context: ctx
      };
      ctx.Consumer = function ContextConsumer({ children }) {
        const val = ReactObj.useContext(ctx);
        return typeof children === 'function' ? children(val) : null;
      };
      return ctx;
    },
    useState(initialState) {
      const rt = activeRuntime;
      const inst = getCurrentInstance();
      const slot = inst.hookIndex++;
      if (!inst.hooks[slot]) {
        const val = typeof initialState === 'function' ? initialState() : initialState;
        const setState = (updater) => {
          if (rt.unmounted) return;
          const prev = inst.hooks[slot].value;
          const next = typeof updater === 'function' ? updater(prev) : updater;
          if (!Object.is(prev, next)) {
            inst.hooks[slot].value = next;
            rt.scheduleRender();
          }
        };
        inst.hooks[slot] = { kind: 'state', value: val, setState };
      }
      return [inst.hooks[slot].value, inst.hooks[slot].setState];
    },
    useReducer(reducer, initialArg, init) {
      const [state, setState] = ReactObj.useState(() =>
        typeof init === 'function' ? init(initialArg) : initialArg
      );
      const dispatch = ReactObj.useCallback(
        (action) => setState((prev) => reducer(prev, action)),
        [reducer]
      );
      return [state, dispatch];
    },
    useRef(initialValue) {
      const inst = getCurrentInstance();
      const slot = inst.hookIndex++;
      if (!inst.hooks[slot]) {
        inst.hooks[slot] = { kind: 'ref', ref: { current: initialValue } };
      }
      return inst.hooks[slot].ref;
    },
    useMemo(factory, deps) {
      const inst = getCurrentInstance();
      const slot = inst.hookIndex++;
      const existing = inst.hooks[slot];
      if (!existing || !deps || !depsAreEqual(existing.deps, deps)) {
        const value = factory();
        inst.hooks[slot] = { kind: 'memo', value, deps };
      }
      return inst.hooks[slot].value;
    },
    useCallback(fn, deps) {
      return ReactObj.useMemo(() => fn, deps);
    },
    useEffect(effectFn, deps) {
      const rt = activeRuntime;
      const inst = getCurrentInstance();
      const slot = inst.hookIndex++;
      const existing = inst.hooks[slot];
      const shouldRun = !existing || deps === undefined || !depsAreEqual(existing.deps, deps);
      if (!existing) {
        inst.hooks[slot] = { kind: 'effect', deps, cleanup: null };
      } else {
        inst.hooks[slot].deps = deps;
      }
      if (shouldRun) {
        rt.pendingEffects.push({
          hook: inst.hooks[slot],
          effectFn
        });
      }
    },
    useLayoutEffect(effectFn, deps) {
      return ReactObj.useEffect(effectFn, deps);
    },
    useContext(ctx) {
      const rt = activeRuntime;
      const stack = rt.contextStacks.get(ctx);
      if (stack && stack.length > 0) {
        return stack[stack.length - 1];
      }
      return ctx?._defaultValue;
    }
  };

  ReactObj.default = ReactObj;

  function setActiveRuntime(rt) {
    activeRuntime = rt;
  }

  return {
    ReactObj,
    jsxRuntimeModule: {
      jsx: jsxRuntime,
      jsxs: jsxRuntime,
      Fragment: FRAGMENT_SYMBOL
    },
    setActiveRuntime,
    getActiveRuntime: () => activeRuntime
  };
}

export function createMobileHarness(options = {}) {
  const { autoConfirmAlerts: initialAutoConfirm = true } = options;

  const reactRuntimeEnv = createReactRuntime();
  const { ReactObj, jsxRuntimeModule, setActiveRuntime } = reactRuntimeEnv;

  const mockState = {
    alerts: [],
    pendingAlert: null,
    autoConfirmAlerts: initialAutoConfirm,
    toasts: [],
    printedPdfs: [],
    sharedFiles: [],
    spokenTexts: [],
    hapticEvents: [],
    navigationCalls: [],
    loadedFonts: [],
    pickedImages: [],
    imagePickerResult: { canceled: false, assets: [{ uri: 'file://mock-captured-doc.jpg' }] },
    currentLanguage: 'hi',
    routeParams: {},
    pendingPromises: new Set()
  };

  let boundI18n = null;
  const loadedModulesCache = new Map();

  function trackPromise(maybePromise) {
    if (maybePromise && typeof maybePromise.then === 'function') {
      mockState.pendingPromises.add(maybePromise);
      Promise.resolve(maybePromise).finally(() => {
        mockState.pendingPromises.delete(maybePromise);
      });
    }
    return maybePromise;
  }

  const navigationStub = {
    navigate(screenName, params = {}) {
      mockState.navigationCalls.push({ action: 'navigate', screen: screenName, params });
    },
    goBack() {
      mockState.navigationCalls.push({ action: 'goBack' });
    },
    setOptions(opts) {
      mockState.navigationCalls.push({ action: 'setOptions', opts });
    },
    addListener() {
      return () => {};
    },
    isFocused() {
      return true;
    }
  };

  const reactNativeMock = {
    Platform: {
      OS: 'android',
      Version: 34,
      select: (obj) => (obj?.android !== undefined ? obj.android : obj?.default)
    },
    Dimensions: {
      get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
      addEventListener: () => ({ remove: () => {} })
    },
    StyleSheet: {
      create: (styles) => styles,
      flatten: (style) => (Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style || {})
    },
    ToastAndroid: {
      SHORT: 0,
      LONG: 1,
      show(message, duration) {
        mockState.toasts.push({ message, duration, timestamp: Date.now() });
      }
    },
    Alert: {
      alert(title, message = '', buttons = []) {
        const record = { title, message, buttons: Array.isArray(buttons) ? buttons : [] };
        mockState.alerts.push(record);
        mockState.pendingAlert = record;

        if (mockState.autoConfirmAlerts && record.buttons.length > 0) {
          const confirmBtn =
            record.buttons.find((b) => b.style !== 'cancel' && typeof b.onPress === 'function') ||
            record.buttons.find((b) => typeof b.onPress === 'function');
          if (confirmBtn) {
            mockState.pendingAlert = null;
            trackPromise(confirmBtn.onPress());
          }
        }
      }
    },
    Animated: {
      Value: class AnimatedValue {
        constructor(v) {
          this._value = v;
        }
        setValue(v) {
          this._value = v;
        }
      },
      timing: () => ({ start: (cb) => cb && cb({ finished: true }) }),
      spring: () => ({ start: (cb) => cb && cb({ finished: true }) }),
      View: 'Animated.View',
      Text: 'Animated.Text'
    },
    View: 'View',
    Text: 'Text',
    TouchableOpacity: 'TouchableOpacity',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    FlatList: 'FlatList',
    RefreshControl: 'RefreshControl',
    TextInput: 'TextInput',
    Modal: 'Modal',
    Switch: 'Switch',
    Image: 'Image',
    ActivityIndicator: 'ActivityIndicator',
    SafeAreaView: 'SafeAreaView',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    StatusBar: 'StatusBar'
  };

  const navigationMock = {
    NavigationContainer: ({ children }) => ReactObj.createElement('NavigationContainer', null, children),
    useNavigation: () => navigationStub,
    useRoute: () => ({ params: mockState.routeParams }),
    useFocusEffect(effectCallback) {
      const rt = reactRuntimeEnv.getActiveRuntime();
      ReactObj.useEffect(() => {
        const cleanup = effectCallback();
        if (rt) {
          rt.focusCallbacks.add(effectCallback);
        }
        return () => {
          if (rt) {
            rt.focusCallbacks.delete(effectCallback);
          }
          if (typeof cleanup === 'function') cleanup();
        };
      }, [effectCallback]);
    },
    createNavigationContainerRef: () => ({ current: navigationStub })
  };

  const bottomTabsMock = {
    createBottomTabNavigator() {
      const Navigator = ({ children }) => ReactObj.createElement('TabNavigator', null, children);
      const Screen = ({ children }) => ReactObj.createElement('TabScreen', null, children);
      return { Navigator, Screen };
    }
  };

  const safeAreaMock = {
    SafeAreaProvider: ({ children }) => ReactObj.createElement('SafeAreaProvider', null, children),
    SafeAreaView: 'SafeAreaView',
    useSafeAreaInsets: () => ({ top: 0, bottom: 10, left: 0, right: 0 })
  };

  const lucideProxy = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then' || typeof prop === 'symbol') return undefined;
        if (prop === '__esModule') return true;
        if (prop === 'default') return lucideProxy;
        const iconName = String(prop);
        return function MockLucideIcon(props) {
          return ReactObj.createElement(`Icon:${iconName}`, props);
        };
      }
    }
  );

  const svgComponent = (name) =>
    function MockSvgElement(props) {
      return ReactObj.createElement(name, props, props?.children);
    };

  const reactNativeSvgMock = {
    default: svgComponent('Svg'),
    Svg: svgComponent('Svg'),
    Path: svgComponent('Path'),
    Rect: svgComponent('Rect'),
    Circle: svgComponent('Circle'),
    Line: svgComponent('Line'),
    Polyline: svgComponent('Polyline'),
    Polygon: svgComponent('Polygon'),
    G: svgComponent('G')
  };

  const expoFontMock = {
    async loadAsync(fontMap) {
      if (fontMap && typeof fontMap === 'object') {
        mockState.loadedFonts.push(...Object.keys(fontMap));
      }
    },
    useFonts(fontMap) {
      if (fontMap && typeof fontMap === 'object') {
        for (const name of Object.keys(fontMap)) {
          if (!mockState.loadedFonts.includes(name)) {
            mockState.loadedFonts.push(name);
          }
        }
      }
      return [true, null];
    },
    isLoaded: () => true
  };

  const expoPrintMock = {
    async printToFileAsync(opts = {}) {
      const uri = `file://mock-report-${mockState.printedPdfs.length + 1}.pdf`;
      mockState.printedPdfs.push({ ...opts, uri, timestamp: Date.now() });
      return { uri };
    },
    async printAsync(opts = {}) {
      mockState.printedPdfs.push({ ...opts, timestamp: Date.now() });
    }
  };

  const expoSharingMock = {
    async isAvailableAsync() {
      return true;
    },
    async shareAsync(uri, opts = {}) {
      mockState.sharedFiles.push({ uri, opts, timestamp: Date.now() });
    }
  };

  const expoHapticsMock = {
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
    NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
    async impactAsync(style) {
      mockState.hapticEvents.push({ type: 'impact', style });
    },
    async notificationAsync(type) {
      mockState.hapticEvents.push({ type: 'notification', style: type });
    },
    async selectionAsync() {
      mockState.hapticEvents.push({ type: 'selection' });
    }
  };

  const expoSpeechMock = {
    speak(text, opts = {}) {
      mockState.spokenTexts.push({ text, options: opts, timestamp: Date.now() });
      if (typeof opts.onStart === 'function') opts.onStart();
      if (typeof opts.onDone === 'function') opts.onDone();
    },
    async stop() {},
    async isSpeakingAsync() {
      return false;
    },
    async getAvailableVoicesAsync() {
      return [
        { language: 'hi-IN', identifier: 'hi-in-x-hie-local' },
        { language: 'en-IN', identifier: 'en-in-local' }
      ];
    }
  };

  const expoImagePickerMock = {
    async requestCameraPermissionsAsync() {
      return { status: 'granted' };
    },
    async requestMediaLibraryPermissionsAsync() {
      return { status: 'granted' };
    },
    async launchCameraAsync(opts = {}) {
      const res = mockState.imagePickerResult;
      mockState.pickedImages.push({ source: 'camera', opts, result: res });
      return res;
    },
    async launchImageLibraryAsync(opts = {}) {
      const res = mockState.imagePickerResult;
      mockState.pickedImages.push({ source: 'library', opts, result: res });
      return res;
    }
  };

  const reactI18nextMock = {
    initReactI18next: {
      type: '3rdParty',
      init(instance) {
        boundI18n = instance;
      }
    },
    I18nextProvider: ({ i18n, children }) => {
      if (i18n) boundI18n = i18n;
      return ReactObj.createElement('I18nextProvider', null, children);
    },
    Trans: ({ i18nKey, children }) => ReactObj.createElement('Text', null, children || i18nKey),
    useTranslation() {
      const inst = boundI18n || i18nextModule.default;
      const [, setLangTick] = ReactObj.useState(0);

      ReactObj.useEffect(() => {
        if (!inst || typeof inst.on !== 'function') return undefined;
        const onChanged = () => setLangTick((n) => n + 1);
        inst.on('languageChanged', onChanged);
        return () => {
          if (typeof inst.off === 'function') inst.off('languageChanged', onChanged);
        };
      }, [inst]);

      const t = (key, defaultValOrOpts) => {
        if (inst && typeof inst.t === 'function' && inst.isInitialized) {
          return inst.t(key, defaultValOrOpts);
        }
        if (typeof defaultValOrOpts === 'string') return defaultValOrOpts;
        if (defaultValOrOpts && typeof defaultValOrOpts === 'object' && defaultValOrOpts.defaultValue) {
          return defaultValOrOpts.defaultValue;
        }
        return key;
      };

      const i18nAdapter = inst && typeof inst.changeLanguage === 'function'
        ? inst
        : {
            language: mockState.currentLanguage,
            changeLanguage: async (lang) => {
              mockState.currentLanguage = lang;
            }
          };

      return { t, i18n: i18nAdapter, ready: true };
    }
  };

  const sqliteWrapperMock = {
    ...sqliteMock,
    async openDatabaseAsync(name = 'sakhinidhi.db') {
      const db = await sqliteMock.openDatabaseAsync(name);
      return enhanceMobileDbForE2E(db);
    }
  };

  const PACKAGE_MOCKS = {
    react: ReactObj,
    'react/jsx-runtime': jsxRuntimeModule,
    'react-native': reactNativeMock,
    '@react-navigation/native': navigationMock,
    '@react-navigation/bottom-tabs': bottomTabsMock,
    'react-native-safe-area-context': safeAreaMock,
    'lucide-react-native': lucideProxy,
    'react-native-svg': reactNativeSvgMock,
    'expo-font': expoFontMock,
    'expo-print': expoPrintMock,
    'expo-sharing': expoSharingMock,
    'expo-haptics': expoHapticsMock,
    'expo-speech': expoSpeechMock,
    'expo-image-picker': expoImagePickerMock,
    'expo-sqlite': sqliteWrapperMock,
    'expo-secure-store': secureStoreMock,
    'expo-av': avMock,
    'react-i18next': reactI18nextMock,
    i18next: i18nextModule
  };

  function resolveModuleFile(specifier, importerFile) {
    if (Object.prototype.hasOwnProperty.call(PACKAGE_MOCKS, specifier)) {
      return { kind: 'mock', key: specifier };
    }

    if (specifier.startsWith('.') || path.isAbsolute(specifier)) {
      const baseDir = importerFile ? path.dirname(importerFile) : MOBILE_SRC_DIR;
      const rawTarget = path.resolve(baseDir, specifier);
      const candidates = [
        rawTarget,
        `${rawTarget}.js`,
        `${rawTarget}.jsx`,
        `${rawTarget}.json`,
        path.join(rawTarget, 'index.js')
      ];
      for (const cand of candidates) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return { kind: 'file', filePath: path.normalize(cand) };
        }
      }
      throw new Error(`Cannot resolve mobile import "${specifier}" from "${importerFile || MOBILE_SRC_DIR}"`);
    }

    return { kind: 'external', key: specifier };
  }

  async function loadResolvedModule(specifier, importerFile = null) {
    const resolved = resolveModuleFile(specifier, importerFile);

    if (resolved.kind === 'mock') {
      return PACKAGE_MOCKS[resolved.key];
    }

    if (resolved.kind === 'external') {
      return await import(resolved.key);
    }

    const absPath = resolved.filePath;
    if (loadedModulesCache.has(absPath)) {
      return loadedModulesCache.get(absPath);
    }

    // JSON files
    if (absPath.endsWith('.json')) {
      const parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
      const jsonMod = { default: parsed, ...parsed };
      loadedModulesCache.set(absPath, jsonMod);
      return jsonMod;
    }

    // Share core stateful services (db, finance, sync, secureStorage, audio) with native Vitest module graph
    const sharedMod = NATIVE_SHARED_MODULES.get(absPath.toLowerCase());
    if (sharedMod) {
      loadedModulesCache.set(absPath, sharedMod);
      return sharedMod;
    }

    const source = fs.readFileSync(absPath, 'utf8');
    const jsxResult = await vite.transformWithOxc(source, absPath, {
      lang: 'jsx',
      jsx: { runtime: 'automatic', importSource: 'react' }
    });
    const ssrResult = await vite.moduleRunnerTransform(jsxResult.code, null, absPath);

    const moduleExports = {};
    loadedModulesCache.set(absPath, moduleExports);

    const ssrImport = async (depSpec) => loadResolvedModule(depSpec, absPath);
    const ssrDynamicImport = async (depSpec) => loadResolvedModule(depSpec, absPath);
    const ssrExportName = (name, getter) => {
      Object.defineProperty(moduleExports, name, {
        enumerable: true,
        configurable: true,
        get: getter
      });
    };
    const ssrExportAll = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      for (const k of Object.keys(obj)) {
        if (k !== 'default' && k !== '__esModule') {
          Object.defineProperty(moduleExports, k, {
            enumerable: true,
            configurable: true,
            get: () => obj[k]
          });
        }
      }
    };

    const localRequire = (reqSpec) => {
      if (/\.(png|jpe?g|gif|webp|svg|ttf|otf|wav|mp3)$/i.test(reqSpec)) {
        return { uri: path.resolve(path.dirname(absPath), reqSpec) };
      }
      if (reqSpec.endsWith('.json')) {
        const jsonPath = path.resolve(path.dirname(absPath), reqSpec);
        return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      }
      if (Object.prototype.hasOwnProperty.call(PACKAGE_MOCKS, reqSpec)) {
        return PACKAGE_MOCKS[reqSpec];
      }
      throw new Error(`Unsupported synchronous require("${reqSpec}") in ${absPath}`);
    };

    const runnerFn = new AsyncFunction(
      '__vite_ssr_import__',
      '__vite_ssr_dynamic_import__',
      '__vite_ssr_exportName__',
      '__vite_ssr_exportAll__',
      'require',
      '__filename',
      '__dirname',
      ssrResult.code
    );

    await runnerFn(
      ssrImport,
      ssrDynamicImport,
      ssrExportName,
      ssrExportAll,
      localRequire,
      absPath,
      path.dirname(absPath)
    );

    return moduleExports;
  }

  async function loadModule(relPath) {
    const absPath = resolveMobilePath(relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Mobile module not found: ${absPath}`);
    }
    return loadResolvedModule(absPath, MOBILE_SRC_DIR);
  }

  function buildRenderedNodeTree(element, instancePath, rt, parentNode = null) {
    if (element === null || element === undefined || typeof element === 'boolean') {
      return null;
    }

    if (typeof element === 'string' || typeof element === 'number') {
      return {
        type: '#text',
        text: String(element),
        props: {},
        children: [],
        parent: parentNode
      };
    }

    if (Array.isArray(element)) {
      return element
        .map((child, idx) => buildRenderedNodeTree(child, `${instancePath}.${idx}`, rt, parentNode))
        .filter(Boolean);
    }

    if (typeof element !== 'object' || element.type === undefined) {
      return null;
    }

    const { type, props = {} } = element;

    // Fragment
    if (type === FRAGMENT_SYMBOL) {
      const node = { type: 'Fragment', props, children: [], parent: parentNode };
      const rawChildren = normalizeChildren([props.children]);
      node.children = rawChildren
        .map((ch, idx) => buildRenderedNodeTree(ch, `${instancePath}.frag.${idx}`, rt, node))
        .flat()
        .filter(Boolean);
      return node;
    }

    // Context Provider
    if (type && typeof type === 'object' && type.$$typeof === CONTEXT_PROVIDER_SYMBOL) {
      const ctx = type._context;
      if (!rt.contextStacks.has(ctx)) rt.contextStacks.set(ctx, []);
      const stack = rt.contextStacks.get(ctx);
      stack.push(props.value);
      try {
        const node = { type: 'ContextProvider', props, children: [], parent: parentNode };
        const rawChildren = normalizeChildren([props.children]);
        node.children = rawChildren
          .map((ch, idx) => buildRenderedNodeTree(ch, `${instancePath}.ctx.${idx}`, rt, node))
          .flat()
          .filter(Boolean);
        return node;
      } finally {
        stack.pop();
      }
    }

    // React.memo wrapper
    let resolvedFn = type;
    if (type && typeof type === 'object' && type.$$typeof === MEMO_SYMBOL) {
      resolvedFn = type.type;
    } else if (type && typeof type === 'object' && type.$$typeof === FORWARD_REF_SYMBOL) {
      const renderFn = type.render;
      resolvedFn = (p) => renderFn(p, props.ref ?? null);
    }

    // Functional component
    if (typeof resolvedFn === 'function') {
      let inst = rt.instances.get(instancePath);
      if (!inst) {
        inst = { path: instancePath, hooks: [], hookIndex: 0 };
        rt.instances.set(instancePath, inst);
      }
      inst.hookIndex = 0;
      rt.seenInstances.add(instancePath);

      const prevInst = rt.currentInstance;
      rt.currentInstance = inst;
      let rendered;
      try {
        rendered = resolvedFn(props);
      } finally {
        rt.currentInstance = prevInst;
      }

      const compNode = {
        type: resolvedFn.name || 'Component',
        component: resolvedFn,
        props,
        children: [],
        parent: parentNode
      };
      const childTree = buildRenderedNodeTree(rendered, `${instancePath}.0`, rt, compNode);
      if (Array.isArray(childTree)) {
        compNode.children = childTree;
      } else if (childTree) {
        compNode.children = [childTree];
      }
      return compNode;
    }

    // Host RN components
    const hostType = String(type);

    // Modal visibility gating: hide closed modals from visible tree
    if (hostType === 'Modal' && props.visible !== undefined && !props.visible) {
      return {
        type: 'Modal',
        props,
        children: [],
        parent: parentNode
      };
    }

    const hostNode = {
      type: hostType,
      props,
      children: [],
      parent: parentNode
    };

    if (hostType === 'FlatList') {
      const listChildren = [];
      if (props.ListHeaderComponent) {
        const hdrEl = typeof props.ListHeaderComponent === 'function'
          ? createElement(props.ListHeaderComponent, {})
          : props.ListHeaderComponent;
        const hdrNode = buildRenderedNodeTree(hdrEl, `${instancePath}.hdr`, rt, hostNode);
        if (hdrNode) listChildren.push(hdrNode);
      }

      const data = Array.isArray(props.data) ? props.data : [];
      if (data.length === 0 && props.ListEmptyComponent) {
        const emptyEl = typeof props.ListEmptyComponent === 'function'
          ? createElement(props.ListEmptyComponent, {})
          : props.ListEmptyComponent;
        const emptyNode = buildRenderedNodeTree(emptyEl, `${instancePath}.empty`, rt, hostNode);
        if (emptyNode) listChildren.push(emptyNode);
      } else if (typeof props.renderItem === 'function') {
        data.forEach((item, index) => {
          const itemKey = typeof props.keyExtractor === 'function'
            ? props.keyExtractor(item, index)
            : (item?.id ?? index);
          const itemEl = props.renderItem({ item, index, separators: {} });
          const itemNode = buildRenderedNodeTree(
            itemEl,
            `${instancePath}.item-${String(itemKey)}`,
            rt,
            hostNode
          );
          if (itemNode) listChildren.push(itemNode);
        });
      }

      if (props.ListFooterComponent) {
        const ftrEl = typeof props.ListFooterComponent === 'function'
          ? createElement(props.ListFooterComponent, {})
          : props.ListFooterComponent;
        const ftrNode = buildRenderedNodeTree(ftrEl, `${instancePath}.ftr`, rt, hostNode);
        if (ftrNode) listChildren.push(ftrNode);
      }

      hostNode.children = listChildren.flat().filter(Boolean);
      return hostNode;
    }

    // RefreshControl on ScrollView
    if (hostType === 'ScrollView' && props.refreshControl) {
      const rcNode = buildRenderedNodeTree(props.refreshControl, `${instancePath}.rc`, rt, hostNode);
      if (rcNode) hostNode.children.push(rcNode);
    }

    const rawChildren = normalizeChildren([props.children]);
    rawChildren.forEach((ch, idx) => {
      const keySuffix = ch && typeof ch === 'object' && ch.key != null ? `k-${String(ch.key)}` : String(idx);
      const childNode = buildRenderedNodeTree(ch, `${instancePath}.${keySuffix}`, rt, hostNode);
      if (Array.isArray(childNode)) {
        hostNode.children.push(...childNode);
      } else if (childNode) {
        hostNode.children.push(childNode);
      }
    });

    return hostNode;
  }

  function extractNodeText(node) {
    if (!node) return '';
    if (node.type === '#text') return node.text;
    return (node.children || []).map(extractNodeText).join('');
  }

  function collectNodes(node, predicate, out = []) {
    if (!node) return out;
    if (predicate(node)) out.push(node);
    for (const child of node.children || []) {
      collectNodes(child, predicate, out);
    }
    return out;
  }

  function findPressableAncestor(node) {
    let cur = node;
    while (cur) {
      if (cur.props && typeof cur.props.onPress === 'function') {
        return cur;
      }
      cur = cur.parent;
    }
    return null;
  }

  async function renderScreen(ComponentOrPath, renderOptions = {}) {
    let Component = ComponentOrPath;
    if (typeof ComponentOrPath === 'string') {
      const mod = await loadModule(ComponentOrPath);
      Component = mod.default || mod;
    }
    if (typeof Component !== 'function' && !(Component && typeof Component === 'object')) {
      throw new Error('renderMobileScreen requires a React component or mobile screen path.');
    }

    const routeParams = renderOptions.route?.params || renderOptions.initialParams || {};
    mockState.routeParams = routeParams;

    const screenProps = {
      navigation: renderOptions.navigation || navigationStub,
      route: renderOptions.route || { params: routeParams },
      ...(renderOptions.props || {})
    };

    const rt = {
      instances: new Map(),
      seenInstances: new Set(),
      currentInstance: null,
      contextStacks: new Map(),
      pendingEffects: [],
      focusCallbacks: new Set(),
      unmounted: false,
      renderScheduled: false,
      tree: null,
      renderCount: 0,
      scheduleRender() {
        if (rt.unmounted || rt.renderScheduled) return;
        rt.renderScheduled = true;
        queueMicrotask(() => {
          rt.renderScheduled = false;
          if (!rt.unmounted) {
            rt.performRender();
          }
        });
      },
      performRender() {
        if (rt.unmounted) return;
        rt.seenInstances.clear();
        rt.pendingEffects = [];

        setActiveRuntime(rt);
        try {
          rt.tree = buildRenderedNodeTree(createElement(Component, screenProps), 'root', rt, null);
          rt.renderCount += 1;
        } finally {
          setActiveRuntime(null);
        }

        // Cleanup unmounted instances
        for (const [instPath, inst] of rt.instances.entries()) {
          if (!rt.seenInstances.has(instPath)) {
            for (const hook of inst.hooks) {
              if (hook.kind === 'effect' && typeof hook.cleanup === 'function') {
                try {
                  hook.cleanup();
                } catch {
                  // ignore unmount cleanup errors
                }
              }
            }
            rt.instances.delete(instPath);
          }
        }

        // Run effects after commit
        const effectsToRun = rt.pendingEffects.splice(0, rt.pendingEffects.length);
        for (const item of effectsToRun) {
          if (typeof item.hook.cleanup === 'function') {
            try {
              item.hook.cleanup();
            } catch {
              // ignore cleanup errors
            }
          }
          setActiveRuntime(rt);
          try {
            const cleanup = item.effectFn();
            item.hook.cleanup = typeof cleanup === 'function' ? cleanup : null;
          } finally {
            setActiveRuntime(null);
          }
        }
      }
    };

    async function flush(rounds = 8) {
      for (let i = 0; i < rounds; i++) {
        if (mockState.pendingPromises.size > 0) {
          await Promise.allSettled(Array.from(mockState.pendingPromises));
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (rt.renderScheduled) {
          rt.renderScheduled = false;
          rt.performRender();
        }
      }
    }

    rt.performRender();
    await flush(6);

    const screenApi = {
      get tree() {
        return rt.tree;
      },
      get renderCount() {
        return rt.renderCount;
      },
      get navigationCalls() {
        return mockState.navigationCalls;
      },
      get alerts() {
        return mockState.alerts;
      },
      text() {
        return extractNodeText(rt.tree);
      },
      findAll(predicate) {
        return collectNodes(rt.tree, predicate, []);
      },
      findAllByType(typeName) {
        return collectNodes(rt.tree, (n) => n.type === typeName, []);
      },
      findByTestId(testID) {
        return collectNodes(rt.tree, (n) => n.props?.testID === testID, [])[0] || null;
      },
      findAllByText(pattern) {
        const isRegex = pattern instanceof RegExp;
        return collectNodes(rt.tree, (n) => {
          if (n.type === '#text') return false;
          const ownText = extractNodeText(n);
          const matches = isRegex ? pattern.test(ownText) : ownText.includes(String(pattern));
          if (!matches) return false;
          // Prefer deepest nodes matching text
          const childMatches = (n.children || []).some((ch) => {
            const chText = extractNodeText(ch);
            return isRegex ? pattern.test(chText) : chText.includes(String(pattern));
          });
          return !childMatches || typeof n.props?.onPress === 'function';
        }, []);
      },
      findByText(pattern, index = 0) {
        const matches = screenApi.findAllByText(pattern);
        if (!matches[index]) {
          throw new Error(`Could not find element matching text ${String(pattern)} (rendered: "${screenApi.text().slice(0, 200)}")`);
        }
        return matches[index];
      },
      async press(target, index = 0) {
        let node = null;
        if (typeof target === 'string' || target instanceof RegExp) {
          const matches = screenApi.findAllByText(target);
          for (const candidate of matches) {
            const pressable = findPressableAncestor(candidate);
            if (pressable) {
              if (index === 0) {
                node = pressable;
                break;
              }
              index--;
            }
          }
          if (!node) {
            const byLabel = collectNodes(
              rt.tree,
              (n) => {
                const lbl = n.props?.accessibilityLabel || n.props?.testID || '';
                const ok = target instanceof RegExp ? target.test(lbl) : lbl.includes(target);
                return ok && typeof n.props?.onPress === 'function';
              },
              []
            );
            node = byLabel[0] || null;
          }
        } else if (target && typeof target === 'object') {
          node = findPressableAncestor(target) || target;
        }

        if (!node || typeof node.props?.onPress !== 'function') {
          throw new Error(`Pressable element not found for target: ${String(target)}`);
        }
        if (node.props.disabled) {
          throw new Error(`Cannot press disabled element for target: ${String(target)}`);
        }

        const res = node.props.onPress();
        trackPromise(res);
        await flush(6);
        return res;
      },
      async changeText(target, value) {
        let inputNode = null;
        const inputs = collectNodes(
          rt.tree,
          (n) => n.type === 'TextInput' || typeof n.props?.onChangeText === 'function',
          []
        );

        if (typeof target === 'number') {
          inputNode = inputs[target] || null;
        } else if (typeof target === 'string' || target instanceof RegExp) {
          inputNode =
            inputs.find((n) => {
              const hay = [n.props?.placeholder, n.props?.testID, n.props?.accessibilityLabel]
                .filter(Boolean)
                .join(' ');
              return target instanceof RegExp ? target.test(hay) : hay.includes(target);
            }) || null;
        } else if (target && typeof target === 'object') {
          inputNode = target;
        }

        if (!inputNode) {
          throw new Error(`TextInput not found for target: ${String(target)}`);
        }

        if (typeof inputNode.props?.onChangeText === 'function') {
          inputNode.props.onChangeText(value);
        } else if (typeof inputNode.props?.onChange === 'function') {
          inputNode.props.onChange({ nativeEvent: { text: value } });
        }
        await flush(4);
      },
      async triggerFocus() {
        const callbacks = Array.from(rt.focusCallbacks);
        for (const cb of callbacks) {
          const maybeCleanup = cb();
          if (typeof maybeCleanup === 'function') {
            maybeCleanup();
          }
        }
        await flush(6);
      },
      async refresh() {
        const rc = collectNodes(rt.tree, (n) => typeof n.props?.onRefresh === 'function', [])[0];
        if (!rc) {
          throw new Error('No RefreshControl with onRefresh found in rendered tree');
        }
        const res = rc.props.onRefresh();
        trackPromise(res);
        await flush(6);
      },
      flush,
      unmount() {
        rt.unmounted = true;
        for (const inst of rt.instances.values()) {
          for (const hook of inst.hooks) {
            if (hook.kind === 'effect' && typeof hook.cleanup === 'function') {
              try {
                hook.cleanup();
              } catch {
                // ignore
              }
            }
          }
        }
        rt.instances.clear();
      }
    };

    return screenApi;
  }

  function resetMocks() {
    mockState.alerts.length = 0;
    mockState.pendingAlert = null;
    mockState.toasts.length = 0;
    mockState.printedPdfs.length = 0;
    mockState.sharedFiles.length = 0;
    mockState.spokenTexts.length = 0;
    mockState.hapticEvents.length = 0;
    mockState.navigationCalls.length = 0;
    mockState.loadedFonts.length = 0;
    mockState.pickedImages.length = 0;
    mockState.routeParams = {};
  }

  return {
    mockState,
    resetMocks,
    setAutoConfirmAlerts(val) {
      mockState.autoConfirmAlerts = Boolean(val);
    },
    async confirmLastAlert(buttonMatcher = null) {
      const alert = mockState.pendingAlert || mockState.alerts[mockState.alerts.length - 1];
      if (!alert || !alert.buttons.length) return false;
      let btn = null;
      if (buttonMatcher) {
        btn = alert.buttons.find((b) =>
          buttonMatcher instanceof RegExp ? buttonMatcher.test(b.text || '') : (b.text || '').includes(buttonMatcher)
        );
      } else {
        btn = alert.buttons.find((b) => b.style !== 'cancel' && typeof b.onPress === 'function');
      }
      mockState.pendingAlert = null;
      if (btn && typeof btn.onPress === 'function') {
        await trackPromise(btn.onPress());
        return true;
      }
      return false;
    },
    setImagePickerResult(res) {
      mockState.imagePickerResult = res;
    },
    setLanguage(lang) {
      mockState.currentLanguage = lang;
      if (boundI18n && typeof boundI18n.changeLanguage === 'function') {
        return boundI18n.changeLanguage(lang);
      }
      return Promise.resolve();
    },
    loadModule,
    loadMobileScreen: loadModule,
    renderScreen,
    renderMobileScreen: renderScreen
  };
}

let defaultHarness = null;

function getDefaultHarness() {
  if (!defaultHarness) {
    defaultHarness = createMobileHarness();
  }
  return defaultHarness;
}

export async function loadMobileScreen(relPath) {
  return getDefaultHarness().loadMobileScreen(relPath);
}

export async function renderMobileScreen(ComponentOrPath, options = {}) {
  const harness = options.harness || getDefaultHarness();
  return harness.renderMobileScreen(ComponentOrPath, options);
}

export function getDefaultMobileHarness() {
  return getDefaultHarness();
}
