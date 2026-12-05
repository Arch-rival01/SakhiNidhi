import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resetMockDatabase } from '../../mocks/expo-sqlite.mock.js';
import * as mobileDbModule from '../../../mobile/src/services/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
export const MOBILE_ROOT = path.join(ROOT_DIR, 'mobile');
export const MOBILE_SRC_DIR = path.join(MOBILE_ROOT, 'src');

const E2E_ENHANCED = Symbol('sakhinidhiMobileDbE2eEnhanced');

function normalizeTableName(name) {
  return String(name || '').trim().toLowerCase();
}

function splitConditions(whereClause) {
  const result = [];
  let buf = '';
  let inQuote = false;
  let quoteChar = '';
  let depth = 0;

  for (let i = 0; i < whereClause.length; i++) {
    const ch = whereClause[i];
    if ((ch === "'" || ch === '"') && (i === 0 || whereClause[i - 1] !== '\\')) {
      if (!inQuote) {
        inQuote = true;
        quoteChar = ch;
      } else if (quoteChar === ch) {
        inQuote = false;
      }
      buf += ch;
      continue;
    }
    if (!inQuote) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      if (depth === 0) {
        const rest = whereClause.slice(i);
        const andMatch = rest.match(/^\s+and\s+/i);
        if (andMatch && buf.trim()) {
          result.push(buf.trim());
          buf = '';
          i += andMatch[0].length - 1;
          continue;
        }
      }
    }
    buf += ch;
  }
  if (buf.trim()) result.push(buf.trim());
  return result;
}

function parseLiteral(raw) {
  const trimmed = String(raw ?? '').trim();
  if (/^null$/i.test(trimmed)) return null;
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  return trimmed;
}

function matchesExtendedWhere(row, whereClause, params = []) {
  if (!whereClause || !whereClause.trim()) return true;
  const conditions = splitConditions(whereClause.replace(/;$/, '').trim());
  let paramIdx = 0;

  for (const cond of conditions) {
    const clean = cond.trim().replace(/\b[a-z_]+\.(\w+)/gi, '$1');

    const likeMatch = clean.match(/^(\w+)\s+like\s+(.+)$/i);
    if (likeMatch) {
      const col = likeMatch[1].toLowerCase();
      const rawPattern = likeMatch[2].trim();
      const pattern = String(rawPattern === '?' ? params[paramIdx++] : parseLiteral(rawPattern));
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
      if (!new RegExp(`^${escaped}$`, 'i').test(String(row[col] ?? ''))) return false;
      continue;
    }

    const cmpMatch = clean.match(/^(\w+)\s*(>=|<=|!=|<>|>|<|=)\s*(.+)$/i);
    if (cmpMatch) {
      const col = cmpMatch[1].toLowerCase();
      const op = cmpMatch[2];
      const rhsRaw = cmpMatch[3].trim();
      const target = rhsRaw === '?' ? params[paramIdx++] : parseLiteral(rhsRaw);
      const val = row[col];

      if (op === '=') {
        if (val !== target && String(val) !== String(target)) return false;
      } else if (op === '!=' || op === '<>') {
        if (val === target) return false;
      } else if (op === '>') {
        if (!(Number(val) > Number(target))) return false;
      } else if (op === '>=') {
        if (!(Number(val) >= Number(target))) return false;
      } else if (op === '<') {
        if (!(Number(val) < Number(target))) return false;
      } else if (op === '<=') {
        if (!(Number(val) <= Number(target))) return false;
      }
      continue;
    }

    const isNullMatch = clean.match(/^(\w+)\s+is\s+(not\s+)?null$/i);
    if (isNullMatch) {
      const col = isNullMatch[1].toLowerCase();
      const isNot = Boolean(isNullMatch[2]);
      const empty = row[col] === null || row[col] === undefined;
      if (isNot ? empty : !empty) return false;
      continue;
    }
  }

  return true;
}

/**
 * Non-invasive E2E wrapper over MockSQLiteDatabase supporting PRAGMA table_info,
 * ALTER TABLE ADD/DROP COLUMN, app_settings, LEFT JOIN / multi-table JOINs, and
 * extended WHERE operators while delegating standard SQL to the underlying mock.
 */
export function enhanceMobileDbForE2E(db) {
  if (!db || db[E2E_ENHANCED]) return db;

  const origExecAsync = db.execAsync.bind(db);
  const origRunAsync = db.runAsync.bind(db);
  const origGetAllAsync = db.getAllAsync.bind(db);
  const origGetFirstAsync = db.getFirstAsync.bind(db);

  db.execAsync = async function e2eExecAsync(sql) {
    if (typeof sql === 'string') {
      const statements = sql
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean);

      for (const stmt of statements) {
        const dropMatch = stmt.match(/^alter\s+table\s+(\w+)\s+drop\s+(?:column\s+)?(\w+)/i);
        if (dropMatch && db.columns) {
          const tbl = normalizeTableName(dropMatch[1]);
          const col = dropMatch[2].toLowerCase();
          if (Array.isArray(db.columns[tbl])) {
            db.columns[tbl] = db.columns[tbl].filter((c) => c !== col);
          }
          for (const row of db.tables?.[tbl] || []) {
            delete row[col];
          }
        }
      }
    }
    return origExecAsync(sql);
  };

  db.runAsync = async function e2eRunAsync(sql, params = []) {
    if (typeof sql === 'string') {
      const lower = sql.trim().toLowerCase();
      if (lower.includes('app_settings') && !db.tables?.app_settings) {
        if (db.tables) db.tables.app_settings = [];
        if (db.columns) db.columns.app_settings = ['key', 'value'];
      }
    }
    return origRunAsync(sql, params);
  };

  db.getAllAsync = async function e2eGetAllAsync(sql, params = []) {
    if (typeof sql !== 'string') return origGetAllAsync(sql, params);
    const trimmed = sql.trim();
    const lower = trimmed.toLowerCase();

    // Ensure PRAGMA table_info returns column metadata cleanly
    const pragmaMatch = trimmed.match(/^pragma\s+table_info\s*\(\s*['"]?(\w+)['"]?\s*\)\s*;?$/i);
    if (pragmaMatch) {
      const tbl = normalizeTableName(pragmaMatch[1]);
      const origRows = await origGetAllAsync(sql, params);
      if (Array.isArray(origRows) && origRows.length > 0) {
        return origRows;
      }
      const cols = db.columns?.[tbl] || Object.keys(db.tables?.[tbl]?.[0] || {});
      return cols.map((name, cid) => ({
        cid,
        name,
        type: 'TEXT',
        notnull: 0,
        dflt_value: null,
        pk: name === 'id' ? 1 : 0
      }));
    }

    // Handle LEFT JOIN / JOIN on members + savings or repayments (used by dynamic reports)
    if (lower.includes('from members') && lower.includes('join savings') && lower.includes('group by')) {
      const members = db.tables?.members || [];
      const savings = db.tables?.savings || [];
      const loans = db.tables?.loans || [];
      return members.map((m) => {
        const memSav = savings
          .filter((s) => s.member_id === m.id)
          .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
        const activeLoan = loans
          .filter((l) => l.member_id === m.id && l.status === 'active')
          .reduce((sum, l) => sum + (Number(l.principal) || 0), 0);
        return {
          ...m,
          total_savings: memSav,
          active_loan: activeLoan
        };
      });
    }

    if (lower.includes('from savings') && lower.includes('join members')) {
      const savings = db.tables?.savings || [];
      const members = db.tables?.members || [];
      let joined = savings.map((s) => {
        const m = members.find((mem) => mem.id === s.member_id) || {};
        return { ...s, member_name: m.name || 'सदस्य', avatar_color: m.avatar_color || '#165A3E' };
      });
      const whereMatch = trimmed.match(/\bwhere\s+(.+?)(?:\s+order\s+by\s+|\s+limit\s+|;?\s*$)/is);
      if (whereMatch) {
        joined = joined.filter((r) => matchesExtendedWhere(r, whereMatch[1], params));
      }
      return joined;
    }

    if (lower.includes('from repayments') && lower.includes('join members')) {
      const repayments = db.tables?.repayments || [];
      const members = db.tables?.members || [];
      let joined = repayments.map((r) => {
        const m = members.find((mem) => mem.id === r.member_id) || {};
        return { ...r, borrower_name: m.name || 'सदस्य', member_name: m.name || 'सदस्य' };
      });
      const whereMatch = trimmed.match(/\bwhere\s+(.+?)(?:\s+order\s+by\s+|\s+limit\s+|;?\s*$)/is);
      if (whereMatch) {
        joined = joined.filter((r) => matchesExtendedWhere(r, whereMatch[1], params));
      }
      return joined;
    }

    const origResult = await origGetAllAsync(sql, params);

    // Fallback when extended WHERE operators (LIKE, >, <, >=, <=) are used on single-table SELECT
    if (
      origResult.length === 0 &&
      /\bwhere\b/i.test(trimmed) &&
      (/\blike\b/i.test(trimmed) || /[<>]=?/.test(trimmed))
    ) {
      const tableMatch = trimmed.match(/\bfrom\s+(\w+)(?:\s+as\s+\w+|\s+\w+)?\s+where\s+(.+?)(?:\s+order\s+by\s+|\s+limit\s+|;?\s*$)/is);
      if (tableMatch) {
        const tbl = normalizeTableName(tableMatch[1]);
        const rows = (db.tables?.[tbl] || []).map((r) => ({ ...r }));
        return rows.filter((r) => matchesExtendedWhere(r, tableMatch[2], params));
      }
    }

    return origResult;
  };

  db.getFirstAsync = async function e2eGetFirstAsync(sql, params = []) {
    if (typeof sql === 'string') {
      const lower = sql.trim().toLowerCase();
      if (lower.includes('from app_settings') && lower.includes('where')) {
        const keyMatch = sql.match(/where\s+key\s*=\s*(?:\?|['"]([^'"]+)['"])/i);
        if (keyMatch) {
          const targetKey = keyMatch[1] ?? String(params[0] ?? '');
          const rows = db.tables?.app_settings || [];
          return rows.find((r) => r.key === targetKey) || null;
        }
      }
    }
    return origGetFirstAsync(sql, params);
  };

  Object.defineProperty(db, E2E_ENHANCED, {
    value: true,
    enumerable: false,
    configurable: false
  });

  return db;
}

export async function getExtendedMockDb() {
  const db = await mobileDbModule.getDatabase();
  return enhanceMobileDbForE2E(db);
}

export async function resetMobileE2eDb(options = {}) {
  const { empty = false } = options;

  if (empty) {
    // Ensure schema/dbInstance is initialized first, then clear all rows without re-seeding
    const db = await mobileDbModule.getDatabase();
    resetMockDatabase(true);
    return enhanceMobileDbForE2E(db);
  }

  resetMockDatabase(false);
  const db = await mobileDbModule.getDatabase();
  // Ensure any schema migrations (e.g. app_settings, extra columns) exist after reset
  if (!db.tables?.app_settings) {
    await db.execAsync('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT);');
  }
  return enhanceMobileDbForE2E(db);
}

export function resolveMobilePath(relPath) {
  const cleaned = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const withoutPrefix = cleaned.startsWith('mobile/src/')
    ? cleaned.slice('mobile/src/'.length)
    : cleaned.startsWith('mobile/')
      ? cleaned.slice('mobile/'.length)
      : cleaned;

  const baseCandidate = cleaned.startsWith('mobile/') && !cleaned.startsWith('mobile/src/')
    ? path.resolve(MOBILE_ROOT, withoutPrefix)
    : path.resolve(MOBILE_SRC_DIR, withoutPrefix);

  const candidates = [
    baseCandidate,
    `${baseCandidate}.js`,
    `${baseCandidate}.jsx`,
    `${baseCandidate}.json`,
    path.join(baseCandidate, 'index.js')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }

  return baseCandidate;
}

export async function tryImportMobileModule(relPath) {
  const resolved = resolveMobilePath(relPath);
  if (!fs.existsSync(resolved)) {
    return {
      loaded: false,
      exists: false,
      path: resolved,
      module: null,
      error: new Error(`Mobile module not found: ${resolved}`)
    };
  }

  try {
    const mod = await import(pathToFileURL(resolved).href);
    return {
      loaded: true,
      exists: true,
      path: resolved,
      module: mod,
      error: null
    };
  } catch (error) {
    return {
      loaded: false,
      exists: true,
      path: resolved,
      module: null,
      error
    };
  }
}

export async function loadMobileService(relPath) {
  const result = await tryImportMobileModule(relPath);
  if (!result.loaded) {
    throw result.error;
  }
  return result.module;
}

export { mobileDbModule };
