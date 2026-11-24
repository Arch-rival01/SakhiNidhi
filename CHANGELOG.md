# Changelog

All notable changes to the SakhiNidhi project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased] - Milestone 1: Baseline Audit, Code Hygiene & Security Hardening

### Added
- **`AUDIT.md`**: Initial dual-client audit report cataloging all static analysis warnings, test metrics, build performance, security findings, and dead assets across Web and Mobile.
- **`SECURITY.md`**: Formal security policy and vulnerability disclosure guidelines with detailed remediation notes for all discovered vulnerabilities.
- **`src/lib/toast.js`**: Isolated toast notification pub-sub service (`showToast`, `registerToastHandler`) separating application notification logic from React component exports.
- **`mobile/src/services/secureStorage.js`**: Hardware-backed cryptographic secure storage service implementing the `PROJECT.md` interface contract (`saveSecret`, `getSecret`, `deleteSecret`) backed by `expo-secure-store` (AES-256 GCM in Android KeyStore / iOS Keychain).
- **Web Security Headers**: Strict `Content-Security-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` in `vercel.json` and matching meta tags in `index.html`.
- **Mobile Dependency**: Added `"expo-secure-store": "~14.0.0"` to `mobile/package.json`.

### Changed
- **`api/sync.js`**:
  - Eliminated hardcoded Supabase project URL (`https://yeqjeslifyxvnjxxkjps.supabase.co`) and Anon JWT fallback strings.
  - Enforced server runtime environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY`).
  - Added HTTP 503 Service Unavailable graceful error response when Supabase credentials are not configured on the server.
- **`backend/server.js`**:
  - Removed hardcoded Supabase URL and dummy key fallback (`dummy_key_until_env_set`).
  - Implemented conditional Supabase client initialization; endpoints return HTTP 503 if unconfigured.
  - Removed unused variable `data` in Supabase upsert response destructuring.
- **`mobile/app.json`**:
  - Configured `"allowBackup": false` under `"android"` to prevent ADB backups and physical USB data extraction of local SHG database.
  - Configured `"usesCleartextTraffic": false` under `"android"` to mandate encrypted HTTPS communication.
- **`src/pages/CKYC.jsx`**:
  - Unexported local helper function `isMemberStrictlyVerified` to restore React Fast Refresh compliance.
  - Removed unused icon imports (`Trash2`, `Building2`, `Filter`, `Smartphone`, `Calendar`).
  - Cleaned unused parameter `onNavigate`.
- **`src/components/Toast.jsx`**:
  - Migrated toast helper logic to `src/lib/toast.js` so `Toast.jsx` exports only the default React component, resolving React Fast Refresh warnings.
- **`src/pages/BankDashboard.jsx`**:
  - Extracted formatted date constant outside the component function at module scope, resolving `react(purity)` compiler warning.
  - Removed unused `loading` state.
  - Cleaned unused icon imports (`motion`, `Calendar`, `Users`, `Award`, `ExternalLink`, `Printer`, `CreditGauge`).
- **`src/App.jsx`**:
  - Implemented lazy state initialization `useState(getInitialRoute)` to resolve `react(set-state-in-effect)`.
  - Reordered `navigateTo` declaration with `useCallback` before `useEffect`, resolving `react(immutability)` and `react-hooks(exhaustive-deps)` warnings.
  - Removed unused state `direction` and unused translation instance `i18n`.
  - Removed unused imports `motion` and `AnimatePresence`.
- **`src/components/TutorialModal.jsx`**:
  - Wrapped `slides` in `useMemo` and added `slides` and `i18n.language` to `useEffect` dependency array.
- **`mobile/src/screens/ReportsScreen.js`**:
  - Extracted `buildReportHtml` and date evaluation outside component function at module scope, resolving `react(purity)` warning.
  - Cleaned unused icon imports (`Share2`, `CheckCircle2`) and unused catch error.
- **`mobile/src/navigation/RootNavigator.js`**:
  - Removed unused imports `View`, `StyleSheet`, `TouchableOpacity`.
- **`mobile/src/screens/LoansScreen.js`**:
  - Removed unused imports `HandCoins`, `Check`.
  - Cleaned unused parameter `navigation`, unused state `members`, and unused mapping parameter `index`.
  - Refactored asynchronous data loading with `useCallback` and safe async initialization in `useEffect`.
- **`mobile/src/screens/CkycScreen.js`**:
  - Removed unused import `FileText`.
  - Refactored asynchronous data loading with `useCallback` and safe async initialization in `useEffect`.
- **`mobile/src/screens/HomeScreen.js`**:
  - Removed unused import `Speech`.
  - Removed unused state `group`.
  - Refactored asynchronous data loading with `useCallback` and safe async initialization in `useEffect`.
- **`mobile/src/screens/MeetingScreen.js`**:
  - Removed unused imports `Speech`, `Users`, `PiggyBank`, `HandCoins`, `Check`, `Volume2`.
  - Refactored asynchronous data loading with safe async initialization in `useEffect`.
- **Web Pages & Components Lint Hygiene**:
  - Cleaned unused imports and variables across `Meeting.jsx`, `Loans.jsx`, `Home.jsx`, `Reports.jsx`, `LandingPage.jsx`, `Onboarding.jsx`, `Download.jsx`, `EmptyState.jsx`, `AmountKeypad.jsx`, `OfflineBanner.jsx`, `ConfirmDialog.jsx`, `StepBar.jsx`, `StatCard.jsx`, `MemberAvatar.jsx`, `AppShell.jsx`, `voice.js`, `score.js`, `permissions.js`, and `pdf.js`.

### Removed
- **`src/App.css`**: Removed 184 lines of unreferenced Vite starter boilerplate CSS.
- **`src/assets/hero.png`**: Removed unreferenced starter graphic (6.7 KB).
- **`src/assets/react.svg`**: Removed unreferenced starter React graphic (4.1 KB).
- **`src/assets/vite.svg`**: Removed unreferenced starter Vite graphic (1.5 KB).

---

## [Unreleased] - Milestone 2: Bug Hunter & Core Reliability

### Added
- **`src/components/ErrorBoundary.jsx`**: Web crash boundary component with fallback UI, error reporting, and retry handlers.
- **`mobile/src/components/GlobalErrorBoundary.js`**: Mobile bilingual crash recovery component (Hindi/English) preventing unhandled exceptions from terminating the app.
- **Multi-Group Data Isolation**: Scoped Dexie and SQLite queries in `Loans.jsx`, `CKYC.jsx`, and `ReportsScreen.js` to prevent cross-group data leakage.
- **Lifecycle & Memory Hardening**: Cleaned unmanaged timer intervals and subscriptions on unmount across modals (`ConfirmDialog.jsx`, `TripleConfirmationModal.jsx`).

---

## [Unreleased] - Milestone 3: Cross-Platform Audio System

### Added
- **`src/lib/audioService.js`**: Unified web audio player with preloading, sound volume control, audio unlock on first user gesture, and debug logging.
- **`mobile/src/services/audio.js`**: Native audio engine built on `expo-av` with iOS `playsInSilentModeIOS: true` and Android audio ducking.
- **Audio Assets**: Generated authentic 16-bit mono PCM WAV audio files for 6 sound keys (`tap`, `coin`, `cash`, `success`, `error`, `bell`) in `public/audio/` and `mobile/assets/audio/`.
- **`mobile/metro.config.js`**: Added audio extensions (`mp3`, `wav`, `m4a`, `aac`, `ogg`) to Metro resolver asset extensions for offline bundling.

---

## [Unreleased] - Milestone 5: UI/UX Redesign & Master Branding

### Added
- **Master Branding Assets**: Processed user circular master emblem (`media_1795491985125_6bc06cde.jpg`) to generate:
  - `public/logo.png`: 512x512 high-resolution transparent circular logo.
  - `public/favicon.ico`, `public/favicon.png`, `public/icons/icon-192.png`, `public/icons/icon-512.png`.
  - `mobile/assets/icon.png`: 1024x1024 app icon.
  - `mobile/assets/adaptive-icon.png`: 1024x1024 Android adaptive foreground icon with safe-zone margin.
  - `mobile/assets/splash-icon.png`: 512x512 splash screen logo.
- **Branding Integration**: Updated `index.html`, `LandingPage.jsx`, `AppShell.jsx`, `App.jsx`, and `Download.jsx` to display the official emblem instead of generic placeholder text.

---

## [Unreleased] - Milestone 6: Android APK Build Resolution & Release Packaging

### Added
- **Standalone Offline Pre-Bundling**: Added explicit pre-bundling step in `.github/workflows/build-apk.yml` running `npx react-native bundle --platform android --dev false --entry-file index.js --bundle-output android/app/src/main/assets/index.android.bundle --assets-dest android/app/src/main/res/`.
- **Diagnostic Bundling Script**: Added `"bundle:android"` script in `mobile/package.json`.
- **Dual APK & AAB Packaging**: Added Google Play Store Android App Bundle generation (`./gradlew bundleRelease`) alongside standalone installable APK (`./gradlew assembleRelease`).
- **CI In-Pipeline Archive Verification**: Implemented strict validation step in CI using `unzip -l` to verify `assets/index.android.bundle` and `lib/arm64-v8a/` native libraries inside `SakhiNidhi.apk` and `index.android.bundle` inside `SakhiNidhi.aab`.
- **CI Dependency & Gradle Caching**: Added `gradle/actions/setup-gradle@v3` and `setup-node@v4` with npm cache for fast, reliable CI builds.
- **Automated Packaging Test Suite**: Created `tests/tier1-features/mobile-apk-packaging.test.js` validating workflow file triggers, pre-bundling parameters, release signing, AAB packaging, CI archive verification, `app.json` Hermes/R8 flags, and AdmZip archive verification algorithm (TC16.1 - TC16.10).

### Changed
- **Release Signing**: Replaced `signingConfig signingConfigs.release` with `signingConfig signingConfigs.debug` via `sed` in CI to produce fully signed, installable standalone APKs without manual upload keys.
- **Eliminated Debug Fallback**: Completely removed silent `|| ./gradlew assembleDebug` fallback from `.github/workflows/build-apk.yml`, ensuring release build failures fail immediately and never ship unbundled 209MB debug builds.
- **Architecture Filtering**: Configured `reactNativeArchitectures=arm64-v8a,armeabi-v7a` in Gradle properties and `"buildArchs": ["arm64-v8a", "armeabi-v7a"]` in `mobile/app.json` under `expo-build-properties` to eliminate x86/x86_64 bloat.
- **R8 Minification & JVM Optimization**: Configured `android.enableMinifyInReleaseBuilds=true`, `org.gradle.parallel=true`, `org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m`, and Kotlin 1.9.25 flags.
- **Release Publishing**: Updated release job in CI to publish both `SakhiNidhi.apk` and `SakhiNidhi.aab` directly to GitHub Releases and upload both as workflow artifacts.

