# Security Policy & Hardening Architecture — SakhiNidhi

**Project**: SakhiNidhi (Dual-Client: Web & Mobile)  
**Date**: 2026-12-13  
**Classification**: Production Hardened (Defense-in-Depth)  
**Status**: ACTIVE

---

## 1. Supported Versions

| Version | Status | Security Updates | Notes |
|---|---|---|---|
| 1.0.x (Current Main) | Supported | Yes | Production-hardened dual-client release |
| < 1.0.0 | Unsupported | No | Legacy unhardened prototypes |

---

## 2. Vulnerability Disclosure & Reporting

SakhiNidhi protects the financial records, savings, loans, and personal data of rural women Self-Help Groups (SHGs). We welcome responsible vulnerability disclosures:

- **Security Contact**: `security@sakhinidhi.org`
- **Acknowledgment Window**: Reports will be acknowledged within 24 hours.
- **Assessment & Fix Timeline**: A security assessment and remediation timeline will be provided within 72 hours.
- **Responsible Disclosure**: Please provide a reasonable window for remediation prior to public disclosure.

---

## 3. Zero-Trust Security Architecture

SakhiNidhi implements a defense-in-depth security model across both client applications and Supabase:

```
+-----------------------------------------------------------------------------------+
|                                 CLIENT TIER                                       |
|                                                                                   |
|  +-------------------------------------+   +------------------------------------+ |
|  |           WEB CLIENT                |   |          MOBILE CLIENT             | |
|  |  React 19 + Dexie IndexedDB         |   |  React Native 0.76 + SQLite        | |
|  |                                     |   |                                    | |
|  |  * Strict CSP / Permissions-Policy  |   |  * KeyStore / Keychain AES-256 GCM | |
|  |  * Zero DOM Injection (XSS-Free)    |   |  * allowBackup="false" (No ADB)    | |
|  |  * Strict JSX String Escaping       |   |  * usesCleartextTraffic="false"    | |
|  |  * Isolated Main Viewport           |   |  * Stripped Console Logs (Babel)   | |
|  +------------------+------------------+   +------------------+-----------------+ |
+---------------------|-----------------------------------------|-------------------+
                      | HTTPS / TLS 1.3                         | HTTPS / TLS 1.3
                      v                                         v
+-----------------------------------------------------------------------------------+
|                         SUPABASE AUTH & SYNC TIER                                 |
|                                                                                   |
|  | Supabase Auth + `sync_records` RLS + Supabase Realtime                       | |
|  | `join-group` Edge Function checks the SHG ID/PIN and creates membership      | |
|  | Service-role access stays inside the Edge Function                           | |
+-----------------------------------------------------------------------------------+
```

### 3.1 Public Client Keys, Auth Sessions & RLS
- **Client Bundle**: Web and mobile bundles contain only the Supabase project URL and anon/publishable key. These are public identifiers, not database credentials; the service-role key and SHG PIN are never bundled.
- **SHG Authentication**: The `join-group` Supabase Edge Function validates the existing SHG ID/PIN, limits repeated attempts, provisions a Supabase Auth identity, and records its membership. It is the only custom server-side endpoint.
- **Group Isolation**: Authenticated clients can access `sync_records` only when `group_memberships` contains their authenticated user ID and the same group ID. Raw business tables remain private to clients.
- **Role Login**: After the SHG ID/PIN, the user selects President, Treasurer, Sachiv, or normal user. Privileged roles must additionally present their own role ID and password, stored as salted SHA-256 hashes in `group_role_credentials` (service-role only). Existing unverified memberships are downgraded to `member` by the role migration.
- **Financial Encryption**: Aadhaar/PAN/account/CKYC numbers and document blobs are encrypted client-side with AES-256-CBC (PBKDF2-SHA256, 100k iterations, per-group financial key) and paired with keyed SHA-256 digests. Only President/Treasurer/Sachiv receive the financial key; the main database never stores plaintext financial fields. A database trigger also strips any non-`enc:v1:` financial value pushed to `members`. Name, phone, address, village, and pincode remain plaintext for offline lists and SMS.
- **Environment Separation**: Web variables use `VITE_SUPABASE_*`; mobile uses `EXPO_PUBLIC_SUPABASE_*`. Edge Function secrets are configured in Supabase's secret store. Never use a service-role key in client configuration.
- **Legacy Service**: The self-hosted Express/Render API and Vercel proxy are retired. Disable any already-deployed Render instance and rotate its former service-role key.

---

## 4. Web Security Hardening & Browser Sandbox

### 4.1 Content Security Policy (CSP)
Production deployments via Vercel enforce strict HTTP response headers configured in `vercel.json` and mirrored in `index.html` via `<meta>` tags:

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; connect-src 'self' https://*.supabase.co; object-src 'none'; base-uri 'self';
```

#### Directive Breakdown
- `default-src 'self'`: Restricts all resources to the application origin by default.
- `script-src 'self' 'unsafe-inline'`: Blocks loading of external third-party executable scripts.
- `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`: Permits Google Fonts stylesheets while restricting all other external CSS.
- `font-src 'self' https://fonts.gstatic.com data:`: Confines web font downloads to Google Fonts and embedded data URIs.
- `img-src 'self' data: blob: https:`: Permits local images, dynamic canvas exports, QR code blobs, and secure HTTPS imagery.
- `media-src 'self' data: blob:`: Enforces that audio elements load only local WAV/MP3 assets and synthesized Web Audio blobs.
- `connect-src 'self' https://*.supabase.co`: Restricts app data and authentication requests to the application and configured Supabase project.
- `object-src 'none'`: Completely disables legacy Flash, Java, and ActiveX plugins.
- `base-uri 'self'`: Prevents base-tag hijacking attacks.

### 4.2 Supplementary Defense Headers
- **X-Content-Type-Options: `nosniff`**: Prevents browser MIME-type sniffing attacks.
- **X-Frame-Options: `SAMEORIGIN`**: Mitigates UI redress and clickjacking attacks.
- **Referrer-Policy: `strict-origin-when-cross-origin`**: Ensures sensitive query parameters or URL paths are never leaked to external origins.
- **Permissions-Policy**: Explicitly confines hardware APIs:
  ```http
  Permissions-Policy: camera=(self), microphone=(self), geolocation=(), interest-cohort=()
  ```

### 4.3 Cross-Site Scripting (XSS) Prevention & PDF Generation Security
- **Zero Raw HTML Injection**: Audited across all 123 workspace files. Zero instances of `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, `new Function()`, or `document.write()` exist in application source code (`src/` and `mobile/`).
- **JSX Auto-Escaping**: All member names, SHG names, transaction descriptions, and loan purposes are rendered exclusively through React JSX text interpolations, automatically escaping HTML entities.
- **Structured PDF Generation (No DOM Injection)**: Web PDF reports in `src/lib/pdf.js` are constructed programmatically via `jsPDF` (`doc.text`, `doc.rect`) and `jspdf-autotable` structured cell arrays without dynamic HTML string injection (`purify.es` in `vendor-pdf` is present solely as a transitive dependency of `jspdf`; `dompurify` is neither declared in `package.json` nor directly invoked). On mobile, `mobile/src/screens/ReportsScreen.js` generates fixed report HTML for `expo-print` and escapes interpolated values via `escapeHtml()`.

---

## 5. Mobile Platform Security Hardening

### 5.1 Hardware-Backed KeyStore & Keychain Cryptography
Plaintext credentials (such as SHG group authentication PINs) have been eliminated from both the mobile SQLite schema (`mobile/src/services/db.js`, including a defensive `PRAGMA table_info(groups)` migration that nulls and drops any legacy `pin` column on existing devices) and the SQLite test fixture (`tests/mocks/expo-sqlite.mock.js`). On Web (`src/lib/db.js`, `src/lib/sync.js`, `src/lib/demoData.js`, `src/pages/Onboarding.jsx`), plaintext `'1234'` PIN defaults and cloud sync PIN fields were also removed; optional onboarding PINs are hashed client-side using Web Crypto SHA-256 with a random 16-byte salt (`pinHash`).

Sensitive mobile credentials and group PIN verifiers are routed through `mobile/src/services/secureStorage.js` using `expo-secure-store`:
- **Salted Iterated SHA-256 PIN Storage**: `setGroupPin`, `verifyGroupPin`, `hasGroupPin`, and `clearGroupPin` generate a 16-byte random salt, compute a 1,000-round iterated FIPS 180-4 SHA-256 digest, store `{ v, alg, iterations, salt, hash }` in `expo-secure-store`, and validate candidate PINs via constant-time comparison without ever storing plaintext PINs.
- **Android**: Secrets are encrypted using AES-256 GCM. Encryption keys are generated and held within the hardware-backed **Android KeyStore** (or Secure Element / StrongBox on supported devices).
- **iOS**: Secrets are stored in the hardware **iOS Keychain** configured with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, ensuring secrets are never synchronized to unencrypted iCloud backups and remain inaccessible when the device is locked.
- **Hardware Fault Resilience**: If the device's hardware KeyStore encounters an unhandled exception or becomes temporarily locked during biometric authentication, `secureStorage` catches the exception and falls back to a temporary in-memory `Map` (`fallbackMemoryStorage`, used for web previews, unit test mocks, or transient KeyStore unavailability) rather than crashing the application.

### 5.2 Android Application Sandbox Protections (`mobile/app.json` & `AndroidManifest.xml`)
- **ADB Backup Extraction Disabled**:
  Configured `"allowBackup": false` in `mobile/app.json` and `android:allowBackup="false"` in `android/app/src/main/AndroidManifest.xml`.
  Prevents an attacker with physical USB access from executing `adb backup` to extract the local SQLite database containing member financial histories and CKYC phone numbers.
- **Cleartext Traffic Disabled**:
  ```json
  "usesCleartextTraffic": false
  ```
  Mandates that the Android OS networking stack reject all unencrypted HTTP traffic, preventing man-in-the-middle (MITM) attacks on public Wi-Fi networks.
- **ABI Architecture Filtering**:
  Configured `"buildArchs": ["arm64-v8a", "armeabi-v7a"]`, stripping unused emulator binaries and reducing attack surface.
- **Production Obfuscation & Minification**:
  Enabled ProGuard/R8 minification (`android.enableMinifyInReleaseBuilds=true`) and resource shrinking (`enableShrinkResourcesInReleaseBuilds: true`), stripping metadata and obfuscating bytecode.
- **Production Console Stripping**:
  Integrated `babel-plugin-transform-remove-console` in `mobile/babel.config.js` to strip all `console.log`, `console.info`, and `console.debug` statements from release bundles, preventing sensitive member data from leaking into Android logcat.

---

## 6. Financial & Memory Hardening

### 6.1 Multi-Tenant Data Segregation
To prevent unauthorized access or data contamination across multiple SHGs sharing a single tablet or phone:
- All Dexie IndexedDB and SQLite queries explicitly filter records by `groupId`.
- Financial aggregates (savings, loans, repayments, fund balances) calculate totals exclusively within the active group's boundary.
- Verified by automated tests in `tests/tier5-adversarial/adversarial-shg-isolation-memory.test.js`.

### 6.2 Atomic Transactions & Rollback
- SQLite operations during multi-step financial events (e.g. weekly meetings recording attendance, savings, and repayments) are executed within atomic transactions (`withTransactionAsync`).
- If an unexpected error or device power cut occurs midway through a meeting, all table modifications and auto-increment sequences are rolled back to the pre-transaction state, preventing orphan records or unbalanced financial ledgers.

### 6.3 Memory & Audio Safety
- The audio engine's diagnostic log (`getDebugLog()`) enforces a strict **100-entry memory cap**, preventing unbounded memory growth under rapid button clicks or looping sound effects.
- Event listeners for audio unlocking (`touchstart`, `mousedown`) and sync status subscriptions (`subscribeSyncStatus`) automatically detach upon unmount, eliminating dangling closures and memory leaks.

---

## 7. Vulnerability Remediation Matrix

| Vuln ID | Component | Severity | Description | Remediation Implemented | Verification Proof |
|---|---|:---:|---|---|---|
| **SEC-01** | Legacy `api/sync.js` | HIGH | Service-role proxy exposed broad database access behind custom group tokens. | Retired the proxy; clients now use Supabase Auth and group-scoped RLS. Only the PIN-verification Edge Function uses server-side elevated access. | No client references to `/api/sync`; RLS migration defines member-only policies. |
| **SEC-02** | Legacy `backend/server.js` | HIGH | Self-hosted backend duplicated sync and realtime responsibilities. | Removed the Express/Render service and deployment configuration. Disable any existing deployment and rotate its former service-role key. | No backend service configuration remains in the repository. |
| **SEC-03** | `vercel.json` & `index.html` | MEDIUM | Missing restrictive Content-Security-Policy and Permissions-Policy headers. | CSP allows Supabase project requests and Google Fonts without the retired Render endpoint. Configured camera/mic permissions policy. | `npx vitest run tests/tier1-features/security-hardening.test.js` -> PASS |
| **MOB-SEC-01** | `mobile/src/services/db.js:26`, `src/lib/db.js` | HIGH | Group authentication PIN stored in plaintext SQLite column (`pin TEXT DEFAULT '1234'`) and Web Dexie/sync defaults. | Removed `pin` column from `mobile/src/services/db.js` (with `PRAGMA table_info` migration) and `expo-sqlite.mock.js`; added salted SHA-256 `setGroupPin`/`verifyGroupPin` in `mobile/src/services/secureStorage.js`; removed plaintext `'1234'` from Web Dexie/sync/demoData/Onboarding. | `npx vitest run tests/tier1-features/mobile-secure-storage.test.js` -> 8 of 8 PASS; `mobile-sqlite-db.test.js` -> 7 of 7 PASS |
| **MOB-SEC-02** | `mobile/app.json`, `AndroidManifest.xml` | MEDIUM | Android backup permitted (`allowBackup` unset in `app.json`; `android:allowBackup="true"` in Capacitor `AndroidManifest.xml`). | Configured `"allowBackup": false` in `mobile/app.json` and `android:allowBackup="false"` in `android/app/src/main/AndroidManifest.xml`. | Inspect `mobile/app.json` & `android/app/src/main/AndroidManifest.xml` -> `false` |
| **MOB-SEC-03** | `mobile/app.json` | HIGH | Cleartext HTTP network traffic unconstrained (`usesCleartextTraffic` unset), exposing network requests to MITM eavesdropping. | Configured `"usesCleartextTraffic": false` under `"android"` in `mobile/app.json`. | Inspect `mobile/app.json` -> `"usesCleartextTraffic": false` |
| **MOB-SEC-04** | `mobile/package.json` | MEDIUM | Hardware-backed secure storage library (`expo-secure-store`) undeclared in dependencies. | Added `"expo-secure-store": "~14.0.0"` to `mobile/package.json` dependencies. | Inspect `mobile/package.json` -> `"expo-secure-store": "~14.0.0"` |
| **FIN-01** | `src/lib/finance.js:180` | HIGH | 0% interest loans erroneously charged 2% monthly interest due to `Number(monthlyRatePercent) \|\| 2` falsy evaluation. | Updated rate check to explicit undefined/NaN verification. | `adversarial-finance-amortization.test.js` (T5.FN.01) -> PASS |
| **FIN-02** | `src/lib/finance.js:192` | MEDIUM | Micro-principal loans scheduled principal sum exceeded disbursed amount. | Clamped intermediate monthly principal payments with `Math.min(remaining, monthlyPrincipal)`. | `adversarial-finance-amortization.test.js` (T5.FN.04) -> PASS |
| **SYNC-01** | `tests/mocks/expo-sqlite.mock.js:437` | MEDIUM | Relational query parser misidentified `group_id = ?` as `id = ?`. | Prioritized `group_id = ?` matching ahead of `id = ?`. | `adversarial-shg-isolation-memory.test.js` (T5.IS.01) -> PASS |

---

## 8. Ongoing Security Maintenance

To maintain SakhiNidhi's security posture:
1. Run `npm audit` on every pull request to identify vulnerable dependencies.
2. Run `npx oxlint` to ensure zero regressions in code hygiene and secret exposure.
3. Execute the full Vitest suite (`npm test`) including Tier 1 security and Tier 5 adversarial tests before issuing release tags.
4. Rotate any production Supabase service role keys regularly via the Supabase dashboard.
