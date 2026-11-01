# SakhiNidhi: Handover

This document is for the developer taking over SakhiNidhi. It covers how the project is laid out, how to run it locally,
how to deploy the website and sync API on Vercel, and how to build the Android APK on your own machine (no cloud build service).

---

## 1. What this project is

SakhiNidhi is an offline-first, voice-enabled accounting app for tribal women's Self-Help Groups (SHGs) in Jharkhand.
One Expo / React Native codebase produces three things:

| Output | What it is | How it is built |
| :--- | :--- | :--- |
| **Android APK** | The app treasurers install on their phones. Works fully offline. | Locally with Gradle (section 5) or by GitHub Actions |
| **Website** (`https://sakhi-nidhi.vercel.app`) | Landing page `/`, download page `/download`, browser version of the app `/app`, bank officer dashboard `/bank/:groupId` | `expo export --platform web` on Vercel (section 4) |
| **Sync API** (`/api/sync`) | Vercel serverless function that proxies the app's sync calls to Supabase | Deployed automatically with the website |

Data lives on the phone first (SQLite) and is pushed to / pulled from Supabase through `/api/sync` when the phone is online.
The app never talks to Supabase directly and holds no database keys.

---

## 2. Project layout

```
App.js, index.js            Entry point (i18n, safe-area and Tailwind setup; registers the app)
app.json                    Expo config: app name, Android package org.sakhinidhi.app, permissions, plugins
src/App.jsx                 Routing: website paths on web, tab navigation in the app, Android back button
src/layouts/AppShell.jsx    App header, language menu, bottom tab bar, scroll container
src/pages/                  Home, Meeting, Loans, CKYC, Reports, Onboarding, BankDashboard, LandingPage, Download
src/components/             Shared UI (BigButton, AmountKeypad, modals, gauges, Toast, ...)
src/lib/db.js               Local database on phones: SQLite (expo-sqlite) with a Dexie-style API
src/lib/db.web.js           Local database on the website: IndexedDB via Dexie, same API
src/lib/storage(.web).js    Small key-value store (replacement for localStorage) for phone / web
src/lib/sync.js             Push/pull sync with /api/sync, online/offline detection
src/lib/voice.js            Text-to-speech, voice input, chimes, haptics
src/lib/voiceParser.js      Hindi number parser, voice commands, Ol Chiki transliteration (pure JS, unit tested)
src/lib/pdf.js              Passbook / cash book / registers / CKYC PDFs (HTML -> PDF via expo-print)
src/lib/finance.js, score.js  Interest, repayments, fund balance, credit score (pure JS, unit tested)
src/lib/config.js           Public URLs (WEB_APP_URL)
src/lib/tw.js               Tailwind theme for twrnc (styling uses Tailwind class strings)
src/i18n/                   Translations: hi, en, sat (Santhali, Ol Chiki), ho, mun
assets/                     App icons, splash, chime sounds
public/                     Website-only static files: index.html template (fonts), downloads/sakhinidhi.apk, icons
api/sync.js                 Vercel serverless sync proxy (api/package.json marks it as an ES module)
supabase_schema.sql         Database tables and policies for Supabase
vercel.json                 Vercel build settings, security headers, rewrites
.github/workflows/build-apk.yml  CI: builds the APK on every push to main and publishes it to GitHub Releases
```

Files ending in `.web.js` are picked automatically for the website build; the plain `.js` file is used on phones.

---

## 3. Local setup

### Prerequisites

- **Node.js 22.13+ or 24.3+** (required by React Native 0.88)
- **npm** (comes with Node)
- For Android builds: **JDK 17 or 21** and the **Android SDK** (section 5)

### Install and configure

```bash
git clone <repo-url> && cd SakhiNidhi
npm ci
cp .env.example .env          # then fill in the values (ask the previous owner for the Supabase keys)
```

`.env` is gitignored. Never commit it.

| Variable | Used by | Notes |
| :--- | :--- | :--- |
| `SUPABASE_URL` | `api/sync.js` (server) | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/sync.js` (server) | Preferred key. Server-side only, never in the app |
| `SUPABASE_ANON_KEY` | `api/sync.js` (server) | Used only if the service role key is empty |
| `EXPO_PUBLIC_WEB_URL` | App | Defaults to `https://sakhi-nidhi.vercel.app` |
| `EXPO_PUBLIC_SYNC_API_URL` | App | Defaults to `<EXPO_PUBLIC_WEB_URL>/api/sync` |

Anything starting with `EXPO_PUBLIC_` is baked into the app bundle at build time and is readable by anyone who has the APK,
so never put secrets in those.

### Run it

```bash
npm start            # Expo dev server. Press "a" (Android emulator/phone), "w" (browser), or scan the QR with Expo Go
npm run web          # Website / browser version only
npm test             # Unit tests (finance engine, voice parser)
npm run lint         # oxlint
npm run build:web    # Production website build into dist/
```

**Expo Go vs a development build:** Expo Go runs everything except voice input (speech recognition needs native code).
For voice input on a phone, run a development build instead: `npx expo run:android` (needs the Android setup from section 5;
it installs a debug app that loads code from the dev server on your computer).

By default the app syncs against the deployed API. To test against a local API, run `npx vercel dev` (Vercel CLI, reads `.env`)
and set `EXPO_PUBLIC_SYNC_API_URL=http://<your-computer-LAN-IP>:3000/api/sync` in `.env` (a phone cannot reach `localhost`).

---

## 4. Deploying the website and sync API on Vercel

All build settings are in `vercel.json`, so Vercel needs almost no configuration.

| Setting | Value (from `vercel.json`) |
| :--- | :--- |
| Build command | `npx expo export --platform web` |
| Output directory | `dist` |
| Framework preset | Other (none) |
| Serverless function | `api/sync.js` -> `/api/sync` |
| Static files | everything in `public/` is copied into `dist/` (including the APK) |
| Rewrites | `/app`, `/download`, `/bank/*` and other paths -> `index.html` (single-page app) |

### First-time setup (dashboard)

1. Push the repository to GitHub.
2. In Vercel: **Add New -> Project**, import the GitHub repository, root directory `./`. Leave build settings on their defaults
   (they are read from `vercel.json`).
3. **Settings -> Environment Variables**: add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_ANON_KEY`) for
   Production and Preview. Optionally add the `EXPO_PUBLIC_*` variables if the domain changes.
   Vercel does not read `.env` from the repository; without these variables `/api/sync` answers `503 Sync Not Configured`.
4. **Settings -> General -> Node.js Version**: 22.x or 24.x.
5. Deploy. After that, every push to the production branch redeploys automatically, and every other branch gets a preview URL.

### Deploying from the terminal instead

```bash
npm i -g vercel
vercel login
vercel link                   # once, connects this folder to the Vercel project
vercel env pull .env          # optional: download the project's env vars into .env
vercel --prod                 # build and deploy to production
```

### Checking a deployment

- `https://<domain>/` landing page, `/download`, `/app`, `/bank/1`
- `https://<domain>/api/sync?action=status` should return JSON with `"configured": true`
- To preview the production website locally: `npm run build:web && npx serve dist -s`

If the domain changes from `sakhi-nidhi.vercel.app`, set `EXPO_PUBLIC_WEB_URL` and rebuild both the website and the APK,
because the app uses it for sync and for the bank dashboard QR code.

---

## 5. Building the Android APK on your own machine (no cloud build)

### One-time machine setup

1. **JDK 17 or 21.** Check with `java -version`. On macOS: `brew install --cask zulu@17` (or any JDK 17/21),
   then point `JAVA_HOME` at it.
2. **Android SDK.** Easiest is to install Android Studio, then in *SDK Manager* install:
   - Android SDK Platform (the latest stable API level)
   - Android SDK Build-Tools
   - Android SDK Platform-Tools (gives you `adb`)
   - NDK (Side by side) and CMake (Gradle can also download these on first build if licenses are accepted)
3. Environment variables (add to `~/.zshrc` or `~/.bashrc`):
   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"     # Linux: $HOME/Android/Sdk
   export PATH="$ANDROID_HOME/platform-tools:$PATH"
   ```
4. Accept SDK licenses once: `yes | "$ANDROID_HOME"/cmdline-tools/latest/bin/sdkmanager --licenses`

### Build the APK

```bash
npm ci
npx expo prebuild --platform android      # generates the native android/ folder from app.json (gitignored)
cd android
./gradlew assembleRelease                 # first build downloads Gradle and dependencies, later builds are faster
```

The APK is written to:

```
android/app/build/outputs/apk/release/app-release.apk
```

Tested on 2026-11-01: macOS, JDK 21, Gradle 9.4.1 (downloaded by the wrapper). A clean first build takes a few minutes and
produces an ~85 MB universal APK (all CPU types), which installed and ran on a Galaxy S25 Ultra.

Install it on a phone connected with USB debugging (or a running emulator):

```bash
adb devices                                  # the phone must show as "device" (accept the USB debugging prompt on the phone)
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

On phones with a second user profile (Samsung Secure Folder, work profile) add `--user 0`:
`adb install --user 0 -r android/app/build/outputs/apk/release/app-release.apk`.

Shortcut that builds and installs in one go: `npx expo run:android --variant release`.

**Why release and not debug:** a release APK contains the JavaScript bundle and runs offline. A debug APK expects the
Metro dev server on your computer and shows a red error screen without it.

**When to re-run prebuild:** `android/` is generated. After changing `app.json` (name, icons, permissions, plugins) or adding a
package with native code, run `npx expo prebuild --platform android --clean` to regenerate it. Do not hand-edit files in
`android/` unless you are prepared to redo the edit after every `--clean`.

### Signing

Out of the box the release build is signed with the Android **debug key**. That is fine for sideloading (WhatsApp, the website
download, GitHub Releases), but:

- Google Play will reject it, and
- Android refuses to install an update signed with a different key over an existing install. Pick one key and keep using it.

To sign with your own key:

1. Create a keystore once and store it **outside** the repo (it must never be committed; `*.keystore` is gitignored):
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore ~/keystores/sakhinidhi-release.keystore \
     -alias sakhinidhi -keyalg RSA -keysize 2048 -validity 10000
   ```
   Back it up somewhere safe. Losing it means existing installs can never be updated.
2. Put the credentials in `~/.gradle/gradle.properties` (your user folder, not the project):
   ```properties
   SAKHINIDHI_STORE_FILE=/Users/<you>/keystores/sakhinidhi-release.keystore
   SAKHINIDHI_STORE_PASSWORD=...
   SAKHINIDHI_KEY_ALIAS=sakhinidhi
   SAKHINIDHI_KEY_PASSWORD=...
   ```
3. After `expo prebuild`, edit `android/app/build.gradle`: add a `release` entry under `signingConfigs` and use it in
   `buildTypes.release`:
   ```groovy
   signingConfigs {
       debug { ... }   // keep as generated
       release {
           storeFile file(SAKHINIDHI_STORE_FILE)
           storePassword SAKHINIDHI_STORE_PASSWORD
           keyAlias SAKHINIDHI_KEY_ALIAS
           keyPassword SAKHINIDHI_KEY_PASSWORD
       }
   }
   buildTypes {
       release {
           signingConfig signingConfigs.release   // was signingConfigs.debug
           ...
       }
   }
   ```
   Redo this step after any `prebuild --clean`.

For the Play Store build an app bundle instead of an APK: `./gradlew bundleRelease`
-> `android/app/build/outputs/bundle/release/app-release.aab`.

### Versioning a release

Before each release, bump `expo.version` in `app.json` (shown to users) and add/increase `expo.android.versionCode`
(an integer Android uses to decide what counts as an update), then re-run `npx expo prebuild --platform android`.

### Publishing the APK on the website

The website's download buttons serve `public/downloads/sakhinidhi.apk`. To ship a new build:

```bash
cp android/app/build/outputs/apk/release/app-release.apk public/downloads/sakhinidhi.apk
git add public/downloads/sakhinidhi.apk && git commit -m "release: update APK" && git push
```

Vercel redeploys and the new APK is live at `/downloads/SakhiNidhi.apk`.

### CI alternative

`.github/workflows/build-apk.yml` does the same steps (prebuild + `assembleRelease`) on GitHub's runners on every push to
`main`, uploads the APK as a workflow artifact and publishes it to the `latest` GitHub Release. It uses the debug key.

### iOS (optional, macOS only)

Requires Xcode and CocoaPods. `npx expo run:ios --configuration Release` builds and runs on a simulator or connected iPhone.
For distribution: `npx expo prebuild --platform ios`, open `ios/SakhiNidhi.xcworkspace` in Xcode, set your Apple team,
then **Product -> Archive**. This needs an Apple Developer account.

---

## 6. Supabase

- Tables and policies are in `supabase_schema.sql`. Run it in the Supabase SQL editor for a new project.
- Only `api/sync.js` talks to Supabase, using the keys from Vercel's environment variables.
- Synced tables: groups, members, meetings, attendance, savings, loans, repayments, audit_log.
  Member KYC documents (Aadhaar, PAN, photos, signatures) stay on the phone and are not synced.

---

## 7. Known issues and next steps

Listed by priority.

1. **Database is publicly writable (security).** `supabase_schema.sql` gives every table `FOR ALL USING (true) WITH CHECK (true)`.
   The Supabase anon key was hardcoded in earlier commits and is in the git history, so anyone can read and change all
   synced data directly. Fix: drop those policies (the API uses the service role key, which bypasses RLS), then rotate or
   disable the legacy anon key in the Supabase dashboard.
2. **`/api/sync` has no caller authentication** and allows any origin (`Access-Control-Allow-Origin: *`). Anyone can pull all
   tables through it. It needs a per-group or per-device token.
3. **Sync ID collisions.** Every phone numbers its records from 1 and sync upserts by that ID, so two phones that both create
   e.g. member #5 overwrite each other in the cloud. Use globally unique IDs (UUIDs) or let the server assign IDs.
4. **Release APK is debug-signed** (section 5, Signing).
5. **`public/downloads/sakhinidhi.apk` is still the old Capacitor build** until a new APK is copied there.
6. **CKYC photos are not downscaled on phones** (about 0.5-1.5 MB each instead of about 150 KB on the web).
   Adding `expo-image-manipulator` to the CKYC picker would fix it.
7. Translation keys `ckyc.pick_gallery` and `ckyc.pick_file` are missing from `src/i18n/*.json`; they fall back to Hindi.
8. PDFs generated on iOS have no page numbers (expo-print limitation); Android and web do.
9. With a large system font size (seen on a Galaxy S25 Ultra), a few single-line labels on Home are cut off
   (e.g. "पासबुक और…"). Allow two lines there or set `maxFontSizeMultiplier` on those texts.

---

## 8. Troubleshooting

| Problem | Fix |
| :--- | :--- |
| `SDK location not found` during Gradle build | Set `ANDROID_HOME`, or create `android/local.properties` with `sdk.dir=/path/to/Android/sdk` |
| Gradle complains about the Java version | Point `JAVA_HOME` at JDK 17 or 21 |
| App changes in `app.json` don't show up in the APK | `npx expo prebuild --platform android --clean`, then rebuild |
| APK shows a red "Unable to load script" screen | You installed a debug build; build `assembleRelease` instead |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` on install | The installed app was signed with a different key; uninstall it first (`adb uninstall org.sakhinidhi.app`) |
| `SecurityException ... access user 150` from adb | The phone has a second profile; add `--user 0` to `adb install` / `pm` commands |
| Voice input says to use the keypad | Running in Expo Go; use a development or release build |
| Sync never succeeds, `/api/sync` returns 503 | Supabase environment variables are missing in Vercel |
| Vercel build fails on Node version | Set Node.js Version to 22.x or 24.x in project settings |
| Website shows boxes instead of Ol Chiki / Devanagari text | `public/index.html` must keep the Google Fonts link |
