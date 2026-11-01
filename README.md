# 🌾 SakhiNidhi (सखीनिधि)
> **Offline-First, Voice-Enabled Micro-Accounting App (Expo / React Native: Android, iOS & Web) for Tribal Self-Help Groups (SHGs)**  
> **Hackathon:** Tribe 2026 | **Theme:** Women-led Enterprises  
> **Target Region:** Jharkhand, India (East Singhbhum, Ranchi, Dumka)  
> **Operating Cost:** ₹0 (100% Free Tools & Open Source)

---

## 🌟 Overview & Low-Literacy Rural UX

SakhiNidhi is engineered specifically for tribal women Self-Help Group (SHG) treasurers and members with low digital literacy. Operating in remote rural areas with zero or unstable internet connectivity, it allows complete accounting, weekly meeting management, loan disbursals, and passbook generation right on basic Android smartphones.

### Low-Literacy UX Principles Built-In:
1. **Icon-First Design:** Every primary action has a prominent, easily recognizable SVG icon (coins = savings, hand with coin = loan, calendar = meeting, people = attendance, bar chart = reports).
2. **Accessible Tap Targets & Typography:** Minimum touch target **56x56px**, high WCAG AA contrast, clean proportional text hierarchy.
3. **One Screen, One Action:** Single primary action fixed at the bottom within comfortable thumb reach.
4. **Universal Voice Assistance:** Every screen features a speaker button that reads its purpose and key amounts aloud (`expo-speech` with `hi-IN`).
5. **Triple Confirmation Feedback:** Every financial transaction gives triple confirmation:
   - 🟢 Animated green tick mark
   - 🗣️ Spoken read-back (e.g. *"Sita Hansda, बचत 100 रुपये जमा हुए"*)
   - 📳 Tactile haptic feedback (`expo-haptics`)
6. **Voice Amount Entry + Hindi Number Parsing:** Speech recognition (`expo-speech-recognition`) parses spoken Hindi amounts (*"sau" -> 100, "do sau" -> 200, "paanch sau" -> 500, "ek hazaar" -> 1000, "dedh sau" -> 150*) alongside an on-screen numeric keypad.
7. **Multi-Language Inclusion:** English, Hindi (हिन्दी), Santhali in Ol Chiki script (ᱥᱟᱱᱛᱟᱲᱤ), Ho (ᱦᱳ), and Mundari (ᱢᱩᱱᱰᱟᱨᱤ), rendered with the system Noto fonts on Android. Translations are static i18next JSON files in `src/i18n/`.

---

## 🌐 Application Architecture & Routes

| Route | View | Description | Access Level |
| :--- | :--- | :--- | :--- |
| `/` | **Public Project Website** | Landing page with Hero, About SakhiNidhi, tribal context, and direct APK download. | Public |
| `/download` | **APK Download Page** | Standalone download page with direct binary `.apk` download and phone QR code. | Public |
| `/app` | **SHG Micro-Accounting UI** | The core app interface packaged inside the Android APK (Meetings, Savings, Loans, Reports). | APK / In-Browser Preview |
| `/bank/:groupId` | **Bank Officer Dashboard** | Read-only portal with 8-week trend charts, loan portfolio donut, and verified audit badge. | **Hidden** (Direct URL / QR Only) |

---

## 🏗️ Tech Stack (₹0 Cost)

- **App:** Expo SDK 58 + React Native 0.88 + React 19 (one codebase for Android, iOS and the web site)
- **Styling:** `twrnc` (Tailwind classes at runtime, same theme tokens as the old web build)
- **Local Source of Truth (Offline):** SQLite via `expo-sqlite` on phones (`src/lib/db.js`), IndexedDB via Dexie on the web (`src/lib/db.web.js`), same API
- **Cloud Sync:** Vercel serverless proxy `api/sync.js` -> Supabase
- **Internationalization:** `i18next` + `react-i18next`
- **Voice:** `expo-speech` (TTS), `expo-speech-recognition` (voice input), `expo-audio` (soundbox chimes), custom Hindi number parser
- **Reports & Registers:** `expo-print` (HTML -> PDF) + `expo-sharing` (Passbook, Cash Book, Loan Register, Attendance, CKYC dossiers)
- **Charts:** `react-native-svg`
- **QR Codes:** `react-native-qrcode-svg`
- **Documents:** `expo-image-picker`, `expo-document-picker`, `expo-file-system`
- **Icons:** `lucide-react-native`
- **Testing:** `vitest` (finance engine & voice parser)

---

## 🚀 Quick Start (Local Setup)

```bash
# 1. Install dependencies (Node 20+)
npm install

# 2. Run unit tests (Finance engine & Voice parser)
npm test

# 3. Start the Expo dev server (press "a" for Android, "w" for web)
npm start

# 4. Run on a connected Android phone/emulator as a native development build
#    (needed for voice input; Expo Go works for everything else)
npm run android

# 5. Build the website (static output in dist/)
npm run build:web
```


---

## 📊 Pre-Loaded Demo Data & Features

The app automatically seeds a realistic 3-month history for instant demonstration:
- **1 SHG:** *Sakhi Mandal, Jamshedpur block* (Sundarnagar, East Singhbhum)
- **10 Tribal Members:** Sita Hansda (Leader), Parvati Murmu (Treasurer), Malati Soren, Sumitra Tudu, Birbaha Hembram, Jasmani Mundu, Sukurmani Purty, Salomi Soy, Champa Samad, Mani Gagrai.
- **3 Months of Weekly Meetings:** 12 locked weekly meetings with ~90% attendance and ₹100 weekly savings per member.
- **4 Real Loans:**
  1. *Sita Hansda:* Livestock/Dairy (₹4,000) - Active, 3 repayments on time.
  2. *Malati Soren:* Farming/Seeds (₹2,500) - Active, 2 repayments on time.
  3. *Jasmani Mundu:* Grocery Shop (₹2,000) - Fully Paid back with interest.
  4. *Sukurmani Purty:* Sewing Machine (₹3,000) - Overdue by 14 days, with ₹20 late fine applied.
- **Transparent Credit Score:** ~78-83 (Good / Bank Ready Band).

---

## ☁️ Cloud Sync & Supabase Setup (Optional)

SakhiNidhi runs **100% offline without cloud setup** (gracefully displaying *"Offline Mode - Local Storage"*). To enable remote cloud backups:

1. Create a free account at [Supabase](https://supabase.com/).
2. Create a new free project and run the following SQL in the **SQL Editor**:

```sql
-- Supabase Tables Schema for SakhiNidhi
CREATE TABLE IF NOT EXISTS groups (
  id BIGINT PRIMARY KEY,
  name TEXT NOT NULL,
  village TEXT,
  meetingDay TEXT,
  weeklySaving NUMERIC DEFAULT 50,
  interestRate NUMERIC DEFAULT 2,
  lateFine NUMERIC DEFAULT 10,
  maxLoanMultiple NUMERIC DEFAULT 3,
  pin TEXT DEFAULT '1234',
  createdAt TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  synced BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS members (
  id BIGINT PRIMARY KEY,
  groupId BIGINT REFERENCES groups(id),
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT DEFAULT 'member',
  avatarColor TEXT,
  active BOOLEAN DEFAULT true,
  joinedDate TIMESTAMP WITH TIME ZONE,
  synced BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS meetings (
  id BIGINT PRIMARY KEY,
  groupId BIGINT REFERENCES groups(id),
  meetingNumber INT,
  meetingDate DATE,
  notes TEXT,
  locked BOOLEAN DEFAULT false,
  createdAt TIMESTAMP WITH TIME ZONE,
  synced BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS savings (
  id BIGINT PRIMARY KEY,
  groupId BIGINT,
  meetingId BIGINT,
  memberId BIGINT,
  amount NUMERIC,
  date DATE,
  reversed BOOLEAN DEFAULT false,
  reversalReason TEXT,
  synced BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS loans (
  id BIGINT PRIMARY KEY,
  groupId BIGINT,
  memberId BIGINT,
  principal NUMERIC,
  interestRate NUMERIC,
  tenureMonths INT,
  purpose TEXT,
  status TEXT,
  issuedDate DATE,
  dueDate DATE,
  synced BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS repayments (
  id BIGINT PRIMARY KEY,
  loanId BIGINT,
  memberId BIGINT,
  meetingId BIGINT,
  amount NUMERIC,
  principalPaid NUMERIC,
  interestPaid NUMERIC,
  finePaid NUMERIC DEFAULT 0,
  date DATE,
  reversed BOOLEAN DEFAULT false,
  synced BOOLEAN DEFAULT true
);
```

3. Copy `.env.example` to `.env` for local development (`.env` is gitignored), and set the same values as **Vercel environment variables** for production (server-side only; the app never talks to Supabase directly, it calls `/api/sync`):
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

---

## 🚢 Deployment on Vercel (100% Free)

`vercel.json` already contains the build settings, so no framework preset is needed:
- **Build command:** `npx expo export --platform web` -> static site in `dist/` (landing page `/`, `/download`, `/app`, `/bank/:groupId`)
- **API:** `api/sync.js` deploys as a serverless function at `/api/sync`
- **Static files:** everything in `public/` (including `public/downloads/sakhinidhi.apk`) is copied into `dist/`

Import the GitHub repo in Vercel and deploy; every push redeploys. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as Vercel environment variables.
Optional app env vars: `EXPO_PUBLIC_WEB_URL` (default `https://sakhi-nidhi.vercel.app`) and `EXPO_PUBLIC_SYNC_API_URL`.

---

## 📱 Building the Android APK

### Option A: GitHub Actions (automatic)
`.github/workflows/build-apk.yml` runs `npx expo prebuild --platform android` and `./gradlew assembleRelease` on every push to `main`,
then publishes `SakhiNidhi.apk` to the `latest` GitHub Release. The release build bundles the JS so it runs fully offline.
It is signed with the debug keystore; add your own keystore before publishing to the Play Store.

### Option B: Local build
```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

### Option C: EAS Build (Expo cloud)
`npx eas build -p android --profile preview` builds a signed APK in the cloud without a local Android SDK.

The `android/` and `ios/` folders are generated by `expo prebuild` and are not committed.

---

## 🏛️ Hidden Bank Officer Dashboard

Available on the website via direct link at `/bank/:groupId` (e.g., `/bank/1`), and in the app from Reports:  
Provides:
- 📊 **Weekly Financial Trends:** 8-week savings collection vs. loan repayments.
- 🎯 **Loan Portfolio Breakdown:** Visual distribution by livelihood (Farming, Livestock, Shop, Tailoring).
- 🛡️ **Verified Records Audit Badge:** Tamper-evident ledger synchronization confirmation.
- 📑 **Comprehensive Loan Register:** Stacked responsive cards on smartphones and multi-column tables on desktop laptops.

---

## 📄 License
MIT License • Built with pride for **Tribe 2026 Hackathon (Women-led Enterprises)**.
