# 🌾 SakhiNidhi (सखीनिधि)
> **Offline-First, Voice-Enabled Micro-Accounting Android APK & Web Platform for Tribal Self-Help Groups (SHGs)**  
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
4. **Universal Voice Assistance:** Every screen features a speaker button that reads its purpose and key amounts aloud (`SpeechSynthesis` with `hi-IN`).
5. **Triple Confirmation Feedback:** Every financial transaction gives triple confirmation:
   - 🟢 Animated green tick mark
   - 🗣️ Spoken read-back (e.g. *"Sita Hansda, बचत 100 रुपये जमा हुए"*)
   - 📳 Tactile haptic vibration (`navigator.vibrate`)
6. **Voice Amount Entry + Hindi Number Parsing:** Web Speech recognition parses spoken Hindi amounts (*"sau" -> 100, "do sau" -> 200, "paanch sau" -> 500, "ek hazaar" -> 1000, "dedh sau" -> 150*) alongside an on-screen numeric keypad.
7. **Multi-Language Inclusion:** English, Hindi (हिन्दी), Santhali in Ol Chiki script (ᱥᱟᱱᱛᱟᱲᱤ), Ho (ᱦᱳ), and Mundari (ᱢᱩᱱᱰᱟᱨᱤ), rendered via Google Fonts (`Noto Sans Ol Chiki`, `Noto Sans Devanagari`).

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

- **Frontend:** React 19, Vite, Tailwind CSS (Mobile-First responsive tokens)
- **Local Source of Truth (Offline):** Dexie.js (IndexedDB)
- **Cloud Sync:** Supabase Auth, Postgres RLS, Realtime, and `@supabase/supabase-js` clients; Edge Function validates SHG ID/PIN
- **Mobile Packaging & OTA Updates:** `@capacitor/core`, `@capacitor/cli` (`capacitor.config.json`)
- **PWA & Offline Service Worker:** `vite-plugin-pwa` with precache & runtime Google Font caching
- **Internationalization:** `i18next` + `react-i18next`
- **Voice Synthesis & Input:** Web Speech API (hi-IN) + custom Hindi number parser
- **Reporting & Registers:** `jsPDF` + `jspdf-autotable` (Passbook, Cash Book, Loan Register, Attendance)
- **Data Visualizations:** `Chart.js` + `react-chartjs-2`
- **QR Code Generation:** `qrcode`
- **Icons & Micro-animations:** `lucide-react` (Zero emojis) + `framer-motion`
- **Testing Engine:** `vitest`

---

## 🚀 Quick Start (Local Setup)

```bash
# 1. Clone repository
git clone https://github.com/your-username/SakhiNidhi.git
cd SakhiNidhi

# 2. Install dependencies (Node 18+)
npm install

# 3. Run unit tests (Finance engine & Voice parser)
npm test

# 4. Start local development server
npm run dev

# 5. Build and preview installable PWA
npm run build
npm run preview
```

Open `http://localhost:5173` in your browser.

Opening `/app` in development starts the local demo automatically. The default web `npm run build` is also local-demo-only. Android release APKs from EAS (`preview`/`production`) and the GitHub Actions workflow require the SHG ID/PIN, the role step, and sync through Supabase. To build the authenticated web client, use `npm run build:authenticated`.

### Role login

After entering the SHG ID and group PIN, the app asks how you are entering: **President**, **Treasurer**, **Sachiv**, or a **normal user**. President/Treasurer/Sachiv must then enter their own unique role ID and password. Demo credentials are not shown inside the app; the seeded values for evaluation are documented here only:

| Role | Role ID | Password |
| --- | --- | --- |
| President | `PRES-1001` | `President@2026` |
| Treasurer | `TREAS-1002` | `Treasurer@2026` |
| Sachiv | `SACHIV-1003` | `Sachiv@2026` |
| Normal user | — | only SHG ID `123456` + PIN `123456` |

Only President, Treasurer, and Sachiv receive the group financial key. Members can read operational sync data, but member records and encrypted financial fields (CKYC document, Aadhaar/other document numbers, account numbers) stay unreadable on their devices. Name, phone, address, and pincode remain plaintext for offline lists and SMS.

> These demo role IDs, passwords, and the `123456` group PIN are seeded for evaluation. Before using a real SHG, replace the PIN hash, role credential hashes, and the per-group financial key with your own values. The app bundle contains no role IDs or passwords.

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

Authenticated web builds (`npm run build:authenticated`) and Android release builds sync directly with Supabase using `@supabase/supabase-js`. Configure web with `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` and mobile with `EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_ANON_KEY`. SHG ID/PIN verification is handled by the `join-group` Supabase Edge Function; all sync table access is restricted by authenticated, group-scoped RLS policies. Never expose a Supabase secret key through a `VITE_` or `EXPO_PUBLIC_` variable.

1. Create a project at [Supabase](https://supabase.com/).
2. In the Supabase SQL Editor, run `supabase_schema.sql`, then apply the migrations in strict date order:
   - `supabase_migrations/20261206_group_sync.sql`
   - `supabase_migrations/20261207_sync_realtime.sql`
   - `supabase_migrations/20261209_direct_supabase_access.sql`
   - `supabase_migrations/20261213_role_login_financial_encryption.sql`
   - `supabase_migrations/20261214_member_scoped_access.sql`
   - `supabase_migrations/20261220_member_roster_role_and_realtime.sql`
   - `supabase_migrations/20261227_member_self_ckyc_and_realtime.sql`
   - `supabase_migrations/20261231_role_hierarchy_and_credentials.sql`
3. Deploy the Edge Function using the Supabase CLI:
   ```bash
   supabase functions deploy join-group
   ```
   The role migration seeds the demo SHG (`123456`/`123456`) with a salted PIN hash, the per-group financial key, and the three role credentials above. The member-scoped migration adds per-member PIN credentials and row-level access; after applying it, President devices must sync each member and set a personal PIN before that member can sign in. Optional environment fallbacks remain available for a custom group:
   ```bash
   supabase secrets set SHG_JOIN_CODE=123456 SHG_DATABASE_GROUP_ID=1 SHG_JOIN_PIN=<private-6-to-12-digit-pin>
   ```
   The Supabase project URL, anon key, and service-role key are provided to the function by the Supabase runtime. Never put the service-role key or SHG PIN in a client environment file.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. For mobile development, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `mobile/.env`. The root `.env` is not uploaded to EAS/GitHub Actions, and unprefixed `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` values are not automatically used by mobile builds. Add the public values to EAS `preview` and `production` environments, and as repository Actions **variables** with those exact `EXPO_PUBLIC_...` names; the GitHub APK workflow stops if either is missing.

Only the anon/publishable key is shipped to clients. Supabase Auth sessions and RLS enforce group and member access; normal members receive their own financial records and a separate names-only roster (and may upload only their own unverified CKYC record), while President, Treasurer, and Sachiv retain group financial access. Role management follows a strict hierarchy: **President** can add/manage Treasurer, Sachiv, and Members (and set Treasurer/Sachiv login credentials + Member PINs); **Treasurer** can add/manage Sachiv and Members (and set Sachiv login credentials + Member PINs); **Sachiv** can add normal Members and set Member PINs. Keep the service-role key server-side in Supabase's secret store. The group PIN, role passwords, and member PINs are stored only as salted SHA-256 hashes, and the financial key is issued only to privileged roles by the `join-group` function after verification.

---

## 🚢 Deployment on Vercel (100% Free)

1. Push your repository to GitHub:
   ```bash
   git init
   git add .
   git commit -m "Initial SakhiNidhi production build"
   git branch -M main
   git remote add origin https://github.com/<your-username>/sakhinidhi.git
   git push -u origin main
   ```
2. Go to [Vercel](https://vercel.com/) and click **"Add New Project"**.
3. Import your GitHub repository.
4. Framework preset: **Vite** (Root Directory: `./`).
5. Click **Deploy**. Your app will be live with full HTTPS (e.g. `https://sakhinidhi.vercel.app`).

---

## 📱 Generating Downloadable Android APK & Over-The-Air (OTA) Updates

### Option A: Direct Download (Ready Right Now)
A binary Android APK package is pre-built and placed at:
- `public/downloads/sakhinidhi.apk`
- Any visitor clicking **"Download APK"** on the website downloads this binary Android package directly.

### Option B: Cloud Build with PWABuilder (Zero Local Tools)
1. Open [PWABuilder](https://www.pwabuilder.com/) in your browser.
2. Enter your live Vercel URL and click **Start**.
3. Click **Package for Stores** -> **Android** -> **Build APK**.
4. Replace `public/downloads/sakhinidhi.apk` with the signed production APK.

### Option C: Capacitor Live Updates (OTA)
- Configured in `capacitor.config.json` with App ID `org.sakhinidhi.app`.
- Supports Over-The-Air (OTA) updates using Capgo or Ionic Appflow so code updates can be pushed to installed phones without re-installing the APK.

---

## 🏛️ Hidden Bank Officer Dashboard

Available via direct link at `/bank/:groupId` (e.g., `/bank/1`):  
Provides:
- 📊 **Weekly Financial Trends:** 8-week savings collection vs. loan repayments.
- 🎯 **Loan Portfolio Breakdown:** Visual distribution by livelihood (Farming, Livestock, Shop, Tailoring).
- 🛡️ **Verified Records Audit Badge:** Tamper-evident ledger synchronization confirmation.
- 📑 **Comprehensive Loan Register:** Stacked responsive cards on smartphones and multi-column tables on desktop laptops.

---

## 📄 License
MIT License • Built with pride for **Tribe 2026 Hackathon (Women-led Enterprises)**.
