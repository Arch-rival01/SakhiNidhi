/**
 * SakhiNidhi Secure Cloud Sync API Proxy (Serverless Function)
 * Runs exclusively on the backend server (Vercel Node.js runtime).
 * Database keys & Supabase credentials are NEVER exposed to client browsers or dev tools.
 */

// Supabase backend credentials from server environment variables
const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://yeqjeslifyxvnjxxkjps.supabase.co'
).replace(/\/+$/, '');

const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InllcWplc2xpZnl4dm5qeHhranBzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMDM0NDcsImV4cCI6MjEwODY3OTQ0N30.Z5Ue5-vqYe5cqPgl8JsV_bz8Jb9ywkfNvUnCSi-y_LU'
).trim();

const ALLOWED_TABLES = new Set([
  'groups',
  'members',
  'meetings',
  'attendance',
  'savings',
  'loans',
  'repayments',
  'audit_log'
]);

export default async function handler(req, res) {
  // CORS Configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Handle GET requests (e.g., list groups, status check)
  if (req.method === 'GET') {
    const action = req.query?.action || 'status';

    if (action === 'groups') {
      try {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/groups?select=*`, {
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`
          }
        });
        const data = await resp.json();
        return res.status(resp.status).json(data);
      } catch (err) {
        return res.status(500).json({ error: 'Failed to fetch groups', message: err.message });
      }
    }

    return res.status(200).json({
      status: 'active',
      service: 'SakhiNidhi Secure Backend Sync',
      configured: Boolean(SUPABASE_URL && SUPABASE_KEY)
    });
  }

  // Handle POST requests
  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const { action, table, payload } = body;

      // 1. PUSH: Upsert rows to a table
      if (action === 'push') {
        if (!table || !ALLOWED_TABLES.has(table)) {
          return res.status(400).json({ error: 'Invalid or missing table name' });
        }
        if (!payload || !Array.isArray(payload) || payload.length === 0) {
          return res.status(200).json({ success: true, count: 0 });
        }

        const resp = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
          method: 'POST',
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          },
          body: JSON.stringify(payload)
        });

        if (!resp.ok) {
          const errText = await resp.text();
          return res.status(resp.status).json({ error: `Supabase error on ${table}`, details: errText });
        }

        return res.status(200).json({ success: true, count: payload.length });
      }

      // 2. PULL: Fetch rows for a table
      if (action === 'pull') {
        if (!table || !ALLOWED_TABLES.has(table)) {
          return res.status(400).json({ error: 'Invalid or missing table name' });
        }

        const resp = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*`, {
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`
          }
        });

        if (!resp.ok) {
          const errText = await resp.text();
          return res.status(resp.status).json({ error: `Supabase error pulling ${table}`, details: errText });
        }

        const rows = await resp.json();
        return res.status(200).json({ success: true, table, rows });
      }

      // 3. PULL_ALL: Fetch all tables for complete sync
      if (action === 'pull_all') {
        const results = {};
        for (const tbl of ALLOWED_TABLES) {
          try {
            const resp = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?select=*`, {
              headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`
              }
            });
            if (resp.ok) {
              results[tbl] = await resp.json();
            } else {
              results[tbl] = [];
            }
          } catch {
            results[tbl] = [];
          }
        }
        return res.status(200).json({ success: true, data: results });
      }

      return res.status(400).json({ error: 'Unknown action specified' });
    } catch (err) {
      return res.status(500).json({ error: 'Internal sync error', message: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

