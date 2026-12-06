# 🚀 SakhiNidhi Backend Service

Standalone Cloud API & Bi-Directional Offline Sync Engine for **SakhiNidhi (सखीनिधि)** — India's Rural SHG Micro-Accounting and CKYC Platform.

---

## 🌟 Features

- **Bi-Directional Sync**: Connects Dexie/IndexedDB on web and SQLite/MMKV on React Native with Supabase PostgreSQL.
- **Enterprise Security**: Powered by Helmet, IP rate limiting, CORS protection, and sanitized 10MB payload thresholds.
- **Realtime Sync**: Authenticated WebSocket notifications relayed from Supabase Realtime to authorized SHG devices.
- **Health & Monitoring**: `/health` reports database latency and Realtime connection status; `/api/stats` provides metrics.
- **Universal Deployment**: Ready to deploy in 1-click on **Render**, **Railway**, **Fly.io**, **Vercel**, or any **Docker / VPS** host.

## Cross-device SHG sync

The web and Android clients join SHG `123456` with a shared 6-12 digit PIN. Keep
that PIN and `SYNC_JWT_SECRET` in the backend host's secret settings; never put
them in the app or source control. The backend issues short-lived, group-scoped
tokens and stores stable-ID records in the same Supabase project in
`public.sync_records`. Existing financial tables are preserved. Supabase
Realtime change events are relayed through the authenticated
`/api/sync/realtime` WebSocket; clients also poll as a recovery fallback.
Offline changes remain on-device until reconnect. CKYC image attachments are
included as data URLs in the protected sync store.

---

## 🛠️ Local Development

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure your `.env` with a Supabase **service-role** key, a private 6–12 digit SHG PIN,
   the database group ID, and a random `SYNC_JWT_SECRET` of at least 32 characters:
   ```bash
   cp .env.example .env
   ```

4. Start the development server (with hot reload):
   ```bash
   npm run dev
   ```

5. Apply `supabase_migrations/20261206_group_sync.sql` and then
   `supabase_migrations/20261207_sync_realtime.sql` in the same Supabase project before deploying.
   The migration preserves legacy tables, creates the conflict-safe sync store, seeds group `123456`
   from existing database group `1`, removes the old public read/write policies, and enables Realtime
   events for that sync store. No second database schema is needed.

6. Check health:
   ```bash
   curl http://localhost:5000/health
   ```

---

## 🌐 1-Click Deployment Options

### Option 1: Deploy on Render.com (Recommended Free Tier)
1. Push your repository to GitHub.
2. Log into [Render Dashboard](https://dashboard.render.com).
3. Click **New +** -> **Web Service**.
4. Connect your repo and set:
   - **Root Directory**: `backend`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
5. Add Environment Variables:
   - `SUPABASE_URL`: Your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: Your Supabase service-role key
   - `SHG_JOIN_PIN`: A private 6–12 digit PIN shared only with authorized SHG users
   - `SYNC_JWT_SECRET`: A random secret with at least 32 characters
   - `SHG_JOIN_CODE`: `123456`
   - `SHG_DATABASE_GROUP_ID`: `1` (must match the group seeded by the migration)
6. Click **Deploy Web Service**!

### Option 2: Deploy on Railway.app
1. Go to [Railway](https://railway.app) and create a new project.
2. Select **Deploy from GitHub repo**.
3. In settings, set **Root Directory** to `/backend`.
4. Railway will automatically detect the Dockerfile or Node.js runtime and deploy instantly.

### Option 3: Deploy with Docker (Any VPS / Cloud Server)
```bash
docker build -t sakhinidhi-backend .
docker run -d -p 5000:5000 --env-file .env sakhinidhi-backend
```

---

## 📡 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | System health status, latency, and uptime |
| `POST` | `/api/groups/join` | Exchange SHG ID + PIN for a group-scoped access token |
| `GET` | `/api/stats` | Group-scoped aggregate statistics (requires access token) |
| `POST` | `/api/sync` | Group-scoped record sync (requires access token) |
| `WebSocket` | `/api/sync/realtime` | SHG-scoped change notifications (authenticate with a group token after connecting) |

