# Security Policy & Hardening Documentation — SakhiNidhi

## Supported Versions
| Version | Supported | Notes |
|---|---|---|
| 1.0.x (Current Main) | Yes | Actively maintained & monitored |
| < 1.0.0 | No | Legacy prototypes |

---

## Reporting a Vulnerability

We take the security of SakhiNidhi and the rural women Self-Help Groups (SHGs) it serves seriously. If you discover a vulnerability, please report it privately:

- **Email**: `security@sakhinidhi.org`
- **Response Window**: Maintainers will acknowledge reports within 24 hours and provide an assessment and timeline within 72 hours.
- **Responsible Disclosure**: Please allow sufficient time for remediation prior to public disclosure.

---

## Security Architecture & Defenses

SakhiNidhi employs a defense-in-depth model across its web and native mobile clients:

### 1. Secret Hygiene & Zero-Trust Cloud Proxying
- **No Client Secrets**: Client bundles (`dist/` on Web, `index.android.bundle` on Mobile) contain zero private API keys, database connection strings, or service role tokens.
- **Serverless API Proxying**: Web clients sync strictly via `/api/sync` on the server runtime, where database credentials reside securely in server environment variables (`process.env.SUPABASE_URL`, `process.env.SUPABASE_SERVICE_ROLE_KEY`).
- **Environment Isolation**: `.env`, `.env.*`, and `.env.local` files are strictly excluded from source control via `.gitignore`.
- **Fail-Safe Service Availability**: If credentials are unset on the backend, proxy handlers immediately return HTTP 503 (`Service Unavailable`) rather than falling back to hardcoded default tokens.

### 2. Native Mobile Hardware Keystore Encryption
- **Hardware-Backed Storage**: Mobile credentials and authentication PINs are managed through `mobile/src/services/secureStorage.js` using `expo-secure-store`.
- **Cryptographic Isolation**: On Android, secrets are encrypted with AES-256 GCM using keys stored in the Android KeyStore. On iOS, secrets are stored in the hardware Keychain accessible only when the device is unlocked (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
- **Sandbox Protection**: `mobile/app.json` enforces `"allowBackup": false` under `"android"`, preventing physical ADB backups and cloud sandbox extraction of SQLite databases containing member PII.
- **Network Traffic Enforcement**: `mobile/app.json` enforces `"usesCleartextTraffic": false`, blocking all non-HTTPS network traffic.

### 3. Web Security Headers & Browser Sandbox
Production deployments via Vercel enforce strict HTTP response headers configured in `vercel.json` and mirrored in `index.html`:
- **Content-Security-Policy (CSP)**:
  ```
  default-src 'self';
  script-src 'self' 'unsafe-inline';
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com data:;
  img-src 'self' data: blob: https:;
  media-src 'self' data: blob:;
  connect-src 'self' https://*.supabase.co https://sakhinidhi-backend.onrender.com;
  object-src 'none';
  base-uri 'self';
  ```
- **X-Content-Type-Options**: `nosniff` prevents MIME-type confusion attacks.
- **X-Frame-Options**: `SAMEORIGIN` prevents clickjacking framing.
- **Referrer-Policy**: `strict-origin-when-cross-origin` protects sensitive URL paths.
- **Permissions-Policy**: Explicitly confines hardware APIs (`camera=(self), microphone=(self), geolocation=(), interest-cohort=()`).

### 4. Cross-Site Scripting (XSS) Prevention
- Zero use of raw DOM injection (`dangerouslySetInnerHTML` or `innerHTML`) across all `.jsx`, `.js`, and `.html` files in the repository.
- User inputs and account names are rendered exclusively through React JSX expressions, leveraging built-in string escaping.
- `DOMPurify` is integrated for any prospective rich-text or HTML parsing needs.

---

## Vulnerabilities Identified & Remediated in Milestone 1

| Vuln ID | Component | Severity | Description | Remediation | Verification Command |
|---|---|---|---|---|---|
| **SEC-01** | `api/sync.js:11,18` | HIGH | Hardcoded Supabase URL and Anon JWT token committed as fallback constants in serverless proxy function. | Removed hardcoded fallback strings. Enforced runtime environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY`) with HTTP 503 fallback. | `Select-String -Path api\sync.js -Pattern "yeqjeslifyxvnjxxkjps"` -> 0 matches |
| **SEC-02** | `backend/server.js:19,34` | HIGH | Hardcoded Supabase project URL and fallback dummy key (`dummy_key_until_env_set`) committed in standalone server. | Enforced environment variables; initialized Supabase client conditionally; returns HTTP 503 if unconfigured. | `Select-String -Path backend\server.js -Pattern "yeqjeslifyxvnjxxkjps"` -> 0 matches |
| **SEC-03** | `vercel.json` & `index.html` | MEDIUM | Missing restrictive Content-Security-Policy and Permissions-Policy headers, leaving client open to unconstrained script injection. | Implemented strict CSP restricting scripts/styles/connect endpoints to `'self'`, Supabase, Render, and Google Fonts. Configured camera/mic permissions policy. | `npx vitest run tests/tier1-features/security-hardening.test.js` -> PASS |
| **MOB-SEC-01** | `mobile/src/services/db.js:26` | HIGH | Group authentication PIN stored in plaintext SQLite column (`pin TEXT DEFAULT '1234'`). | Implemented `mobile/src/services/secureStorage.js` utilizing `expo-secure-store` with hardware-backed KeyStore/Keychain AES-256 GCM encryption. | `npx vitest run tests/tier1-features/mobile-secure-storage.test.js` -> 5 of 5 PASS |
| **MOB-SEC-02** | `mobile/app.json` | MEDIUM | Android backup permitted by default (`allowBackup` unset). An attacker with physical USB access could extract SQLite database via `adb backup`. | Configured `"allowBackup": false` under `"android"` in `mobile/app.json`. | Inspect `mobile/app.json` -> `"allowBackup": false` |
| **MOB-SEC-03** | `mobile/app.json` | HIGH | Cleartext HTTP network traffic unconstrained (`usesCleartextTraffic` unset), exposing network requests to MITM eavesdropping. | Configured `"usesCleartextTraffic": false` under `"android"` in `mobile/app.json`. | Inspect `mobile/app.json` -> `"usesCleartextTraffic": false` |
| **MOB-SEC-04** | `mobile/package.json` | MEDIUM | Hardware-backed secure storage library (`expo-secure-store`) undeclared in dependencies. | Added `"expo-secure-store": "~14.0.0"` to `mobile/package.json` dependencies. | Inspect `mobile/package.json` -> `"expo-secure-store": "~14.0.0"` |
