import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { WebSocket, WebSocketServer } from 'ws';
import { createGroupToken, verifyGroupToken, verifyJoinPin } from './syncAuth.js';

// Load environment variables
dotenv.config();

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'production';

// Supabase configuration - Kept 100% private on server
const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ''
).replace(/\/+$/, '');

const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();
const SYNC_JWT_SECRET = process.env.SYNC_JWT_SECRET || '';
const SHG_JOIN_CODE = process.env.SHG_JOIN_CODE || '123456';
const SHG_DATABASE_GROUP_ID = Number(process.env.SHG_DATABASE_GROUP_ID || 1);
const SHG_JOIN_PIN = process.env.SHG_JOIN_PIN || '';

const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

if (!isSupabaseConfigured) {
  console.warn('⚠️ WARNING: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured. Sync is unavailable.');
}

// Initialize Supabase Client only when configured
const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
  : null;

const ALLOWED_TABLES = new Set([
  'groups',
  'members',
  'meetings',
  'attendance',
  'savings',
  'fines',
  'loans',
  'repayments',
  'audit_log'
]);

const app = express();

// Security Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// CORS Middleware
const defaultAllowedOrigins = [
  'https://sakhinidhi.app',
  'https://sakhi-nidhi.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost'
];

const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const allowedOriginSet = new Set([...defaultAllowedOrigins, ...extraOrigins]);
const realtimeClients = new Set();
const realtimeWss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
let realtimeStatus = supabase ? 'connecting' : 'unconfigured';
let realtimeChannel = null;

function isAllowedWebSocketOrigin(origin) {
  if (!origin) return true;
  let normalizedOrigin = origin;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    return false;
  }
  if (allowedOriginSet.has(normalizedOrigin) || allowedOriginSet.has(origin)) return true;
  return NODE_ENV === 'development' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin);
}

function broadcastSyncRecordChange(change) {
  const record = change?.new?.group_id ? change.new : change?.old;
  const groupId = Number(record?.group_id);
  if (!groupId) return;
  const message = JSON.stringify({
    type: 'sync_records_changed',
    updatedAt: record.updated_at || new Date().toISOString()
  });
  for (const client of realtimeClients) {
    if (client.groupId !== groupId || client.readyState !== WebSocket.OPEN) continue;
    client.send(message, (error) => {
      if (error) console.error('Unable to deliver sync notification.', error.message);
    });
  }
}

function broadcastRealtimeAvailability(available) {
  const message = JSON.stringify({ type: 'realtime_status', available });
  for (const client of realtimeClients) {
    if (client.groupId !== null && client.readyState === WebSocket.OPEN) {
      client.send(message, (error) => {
        if (error) console.error('Unable to deliver Realtime status.', error.message);
      });
    }
  }
}

if (supabase) {
  realtimeChannel = supabase
    .channel('sakhinidhi-sync-records')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'sync_records',
      filter: `group_id=eq.${SHG_DATABASE_GROUP_ID}`
    }, broadcastSyncRecordChange)
    .subscribe((status, error) => {
      realtimeStatus = String(status).toLowerCase();
      broadcastRealtimeAvailability(status === 'SUBSCRIBED');
      if (status === 'SUBSCRIBED') {
        console.log('Supabase Realtime subscription connected for sync_records.');
      } else if (error || ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        console.error('Supabase Realtime subscription unavailable.', error?.message || status);
      }
    });
}

app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser / native mobile requests without an Origin header
    if (!origin) return callback(null, true);
    if (process.env.CORS_ALLOW_ALL === 'true') {
      return callback(null, true);
    }

    let normalizedOrigin = origin;
    try {
      normalizedOrigin = new URL(origin).origin;
    } catch {
      return callback(new Error('CORS: Invalid origin'), false);
    }

    if (allowedOriginSet.has(normalizedOrigin) || allowedOriginSet.has(origin)) {
      return callback(null, true);
    }

    if (NODE_ENV === 'development' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)) {
      return callback(null, true);
    }

    return callback(new Error(`CORS: Origin ${origin} not allowed`), false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));

// Request Logging
app.use(morgan(NODE_ENV === 'development' ? 'dev' : 'combined'));

// Allow active cross-device sync sessions behind a shared rural/mobile IP.
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too Many Requests',
    message: 'Rate limit exceeded (600 requests/minute). Please wait before making more requests.'
  }
});
app.use('/api/', limiter);
const joinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many PIN attempts. Try again in 15 minutes.' }
});

// Body Parsing Middleware (10MB limit for offline batched sync payloads)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 1. Healthcheck Endpoint
app.get('/health', async (req, res) => {
  let dbStatus = 'healthy';
  let latencyMs = 0;
  const start = Date.now();

  if (!supabase) {
    dbStatus = 'unconfigured';
  } else {
    try {
      const { error } = await supabase.from('groups').select('id').limit(1);
      latencyMs = Date.now() - start;
      if (error) dbStatus = `degraded (${error.message})`;
    } catch (err) {
      dbStatus = `unreachable (${err.message})`;
    }
  }

  res.status(200).json({
    status: 'online',
    service: 'SakhiNidhi Core Backend & Sync API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      status: dbStatus,
      latencyMs
    },
    realtime: {
      status: realtimeStatus
    },
    environment: NODE_ENV
  });
});

app.get('/', (req, res) => {
  res.status(200).json({
    name: 'SakhiNidhi Standalone Backend',
    description: 'Rural SHG Micro-Accounting & CKYC Cloud Sync Engine',
    health: '/health',
    endpoints: {
      sync: 'POST /api/sync',
      realtime: 'WebSocket /api/sync/realtime',
      join: 'POST /api/groups/join',
      stats: 'GET /api/stats'
    }
  });
});

// 2. Join the configured SHG using its public code and separately configured PIN.
app.post('/api/groups/join', joinLimiter, async (req, res) => {
  if (!supabase) {
    return res.status(503).json({ error: 'Service Unavailable', message: 'Supabase credentials are not configured on the server.' });
  }
  if (!SYNC_JWT_SECRET || SYNC_JWT_SECRET.length < 32 || !SHG_JOIN_PIN) {
    return res.status(503).json({ error: 'Group access is not configured on the server.' });
  }
  const { shgCode, pin } = req.body || {};
  if (String(shgCode || '') !== SHG_JOIN_CODE || !verifyJoinPin(String(pin || ''), SHG_JOIN_PIN)) {
    return res.status(401).json({ error: 'Invalid SHG ID or group PIN.' });
  }
  try {
    const { data, error } = await supabase
      .from('groups')
      .select('*')
      .eq('id', SHG_DATABASE_GROUP_ID)
      .eq('shg_code', SHG_JOIN_CODE)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: 'Database query failed', message: error.message });
    }
    if (!data) {
      return res.status(404).json({ error: 'The configured SHG was not found in the main database.' });
    }

    const accessToken = createGroupToken(
      { groupId: data.id, shgCode: SHG_JOIN_CODE },
      SYNC_JWT_SECRET
    );
    return res.status(200).json({
      token: accessToken,
      group: {
        id: Number(data.id),
        shgCode: SHG_JOIN_CODE,
        name: data.name,
        village: data.village,
        meetingDay: data.meeting_day || 'Thursday',
        weeklySaving: Number(data.weekly_saving) || 100,
        interestRate: Number(data.interest_rate) || 2,
        lateFine: Number(data.late_fine) || 10,
        maxLoanMultiple: Number(data.max_loan_multiple) || 3
      }
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unable to join SHG.', message: err.message });
  }
});

function requireGroupAccess(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const claims = verifyGroupToken(token, SYNC_JWT_SECRET);
  if (!claims || claims.shgCode !== SHG_JOIN_CODE || claims.groupId !== SHG_DATABASE_GROUP_ID) {
    return res.status(401).json({ error: 'Valid SHG access is required.' });
  }
  req.groupAccess = claims;
  return next();
}

// 3. Platform Stats API (public aggregate data only)
app.get('/api/stats', requireGroupAccess, async (req, res) => {
  if (!supabase) {
    return res.status(503).json({ error: 'Service Unavailable', message: 'Supabase credentials are not configured on the server.' });
  }
  const groupId = Number(req.groupAccess.groupId);
  try {
    const [groupsRes, membersRes, loansRes, meetingsRes] = await Promise.all([
      supabase.from('groups').select('id', { count: 'exact', head: true }).eq('id', groupId),
      supabase.from('members').select('id', { count: 'exact', head: true }).eq('group_id', groupId),
      supabase.from('loans').select('id', { count: 'exact', head: true }).eq('group_id', groupId),
      supabase.from('meetings').select('id').eq('group_id', groupId)
    ]);

    const meetingIds = (meetingsRes.data || []).map((meeting) => meeting.id);
    const savingsRes = meetingIds.length
      ? await supabase.from('savings').select('amount').in('meeting_id', meetingIds)
      : { data: [], error: null };
    const totalSavingsSum = (savingsRes.data || []).reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

    return res.status(200).json({
      totalGroups: groupsRes.count || 0,
      totalMembers: membersRes.count || 0,
      totalLoansDisbursed: loansRes.count || 0,
      totalSavingsVolume: totalSavingsSum,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to compute group stats.', message: err.message });
  }
});

// 4. Group-scoped append/update sync endpoint.
app.post('/api/sync', requireGroupAccess, async (req, res) => {
  if (!supabase) {
    return res.status(503).json({ error: 'Service Unavailable', message: 'Supabase credentials are not configured on the server.' });
  }
  try {
    const { action, records, since } = req.body || {};
    const groupId = req.groupAccess.groupId;

    if (action === 'push') {
      if (!Array.isArray(records) || records.length > 500) {
        return res.status(400).json({ error: 'Sync batch must be an array of at most 500 records.' });
      }

      const updatedAt = new Date().toISOString();
      const rows = records.map((record) => {
        if (
          !record ||
          !ALLOWED_TABLES.has(record.tableName) ||
          typeof record.syncId !== 'string' ||
          record.syncId.length < 3 ||
          record.syncId.length > 200 ||
          !record.payload ||
          typeof record.payload !== 'object' ||
          Array.isArray(record.payload) ||
          !record.refs ||
          typeof record.refs !== 'object' ||
          Array.isArray(record.refs)
        ) {
          throw new Error('Invalid sync record.');
        }

        const payload = { ...record.payload };
        delete payload.pin;
        delete payload.pin_hash;
        payload.group_id = groupId;

        return {
          group_id: groupId,
          table_name: record.tableName,
          sync_id: record.syncId,
          payload,
          refs: record.refs,
          updated_at: updatedAt
        };
      });
      if (rows.length === 0) {
        return res.status(200).json({ success: true, count: 0, serverTime: updatedAt });
      }

      const { error } = await supabase
        .from('sync_records')
        .upsert(rows, { onConflict: 'group_id,table_name,sync_id' });

      if (error) {
        return res.status(500).json({ error: 'Supabase sync write failed.', message: error.message });
      }

      return res.status(200).json({
        success: true,
        action: 'push',
        count: rows.length,
        serverTime: updatedAt
      });
    }

    if (action === 'pull') {
      if (since != null && (typeof since !== 'string' || Number.isNaN(Date.parse(since)))) {
        return res.status(400).json({ error: 'Invalid sync cursor.' });
      }

      let query = supabase
        .from('sync_records')
        .select('table_name,sync_id,payload,refs,updated_at')
        .eq('group_id', groupId)
        .order('updated_at', { ascending: true })
        .limit(5000);
      if (since) query = query.gte('updated_at', since);

      const { data, error } = await query;
      if (error) {
        return res.status(500).json({ error: 'Supabase sync read failed.', message: error.message });
      }

      return res.status(200).json({
        success: true,
        records: data || [],
        serverTime: new Date().toISOString()
      });
    }

    return res.status(400).json({ error: 'Unknown sync action. Expected "push" or "pull".' });
  } catch (err) {
    if (err.message === 'Invalid sync record.') {
      return res.status(400).json({ error: err.message });
    }
    console.error('Sync Error:', err);
    return res.status(500).json({ error: 'Internal sync server error.' });
  }
});

// Fallback 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found', path: req.originalUrl });
});

// Start Server
const server = app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`SakhiNidhi Standalone Backend Service`);
  console.log(`Server listening on port: ${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
  console.log(`Supabase URL: ${SUPABASE_URL}`);
  console.log(`Health Check: http://localhost:${PORT}/health`);
  console.log(`====================================================`);

  // Auto Keep-Alive / Anti-Sleep Pinger for Render Free Tier
  // Render spins down free web services after 15 minutes of inactivity.
  // Pinging the public /health URL every 12 minutes keeps the container warm 24/7.
  const externalUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || 'https://sakhinidhi-backend.onrender.com';
  if (NODE_ENV === 'production' && externalUrl) {
    const PING_INTERVAL_MS = 12 * 60 * 1000; // 12 minutes
    console.log(`[Keep-Alive] Initialized self-ping every 12 mins targeting: ${externalUrl}/health`);

    setInterval(async () => {
      try {
        const pingRes = await fetch(`${externalUrl.replace(/\/+$/, '')}/health`);
        const status = pingRes.status;
        console.log(`[Keep-Alive] Inbound self-ping sent at ${new Date().toISOString()} -> Status: ${status} (Render stayed awake)`);
      } catch (err) {
        console.warn(`[Keep-Alive] Self-ping notice:`, err.message);
      }
    }, PING_INTERVAL_MS);
  }
});

const realtimeHeartbeat = setInterval(() => {
  for (const client of realtimeClients) {
    if (client.readyState !== WebSocket.OPEN) continue;
    if (client.isAlive === false) {
      client.terminate();
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 30_000);
realtimeHeartbeat.unref?.();

server.on('upgrade', (request, socket, head) => {
  let pathname;
  try {
    pathname = new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname !== '/api/sync/realtime' || !isAllowedWebSocketOrigin(request.headers.origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  realtimeWss.handleUpgrade(request, socket, head, (client) => {
    realtimeWss.emit('connection', client, request);
  });
});

realtimeWss.on('connection', (client) => {
  client.isAlive = true;
  client.groupId = null;
  realtimeClients.add(client);
  const authTimeout = setTimeout(() => client.close(1008, 'Group authorization required.'), 5000);

  client.on('pong', () => {
    client.isAlive = true;
  });
  client.on('message', (message) => {
    if (client.groupId !== null) {
      let data;
      try {
        data = JSON.parse(message.toString());
      } catch {
        client.close(1008, 'Invalid message.');
        return;
      }
      if (data.type === 'ping') client.send(JSON.stringify({ type: 'pong' }));
      return;
    }

    let data;
    try {
      data = JSON.parse(message.toString());
    } catch {
      client.close(1008, 'Invalid authorization message.');
      return;
    }
    const claims = data.type === 'auth'
      ? verifyGroupToken(data.token, SYNC_JWT_SECRET)
      : null;
    if (!claims || claims.shgCode !== SHG_JOIN_CODE || claims.groupId !== SHG_DATABASE_GROUP_ID) {
      client.close(1008, 'Valid SHG access is required.');
      return;
    }

    clearTimeout(authTimeout);
    client.groupId = claims.groupId;
    client.send(JSON.stringify({ type: 'authenticated', realtime: realtimeStatus === 'subscribed' }));
  });
  client.on('close', () => {
    clearTimeout(authTimeout);
    realtimeClients.delete(client);
  });
  client.on('error', (error) => {
    console.error('Realtime client socket error.', error.message);
  });
});

// Graceful Shutdown
function handleShutdown(signal) {
  console.log(`Received ${signal}. Gracefully closing HTTP server...`);
  clearInterval(realtimeHeartbeat);
  for (const client of realtimeClients) client.close(1001, 'Server shutting down.');
  realtimeWss.close();
  if (realtimeChannel) supabase.removeChannel(realtimeChannel);
  server.close(() => {
    console.log('HTTP server closed. Exiting process.');
    process.exit(0);
  });
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

