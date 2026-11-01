import * as SQLite from 'expo-sqlite';

/**
 * Offline source of truth: SQLite (expo-sqlite) with a small Dexie-compatible API,
 * so screens keep calling db.members.toArray(), db.savings.add(...), etc.
 * Each table stores one JSON document per row with an autoincrement integer id.
 */

const TABLES = [
  'groups',
  'members',
  'meetings',
  'attendance',
  'savings',
  'loans',
  'repayments',
  'fines',
  'audit_log',
  'sync_queue'
];

const sqlite = SQLite.openDatabaseSync('sakhinidhi.db');

sqlite.execSync(
  'PRAGMA journal_mode = WAL;\n' +
  TABLES.map(t => `CREATE TABLE IF NOT EXISTS "${t}" (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);`).join('\n')
);

function toRow(record) {
  if (!record) return null;
  return { ...JSON.parse(record.data), id: record.id };
}

function serialize(obj) {
  const { id, ...rest } = obj || {};
  return JSON.stringify(rest);
}

class Collection {
  constructor(table, predicate) {
    this.table = table;
    this.predicates = predicate ? [predicate] : [];
    this.filters = [];
  }

  or(field) {
    return {
      equals: (value) => {
        this.predicates.push(row => row[field] === value);
        return this;
      },
      anyOf: (values) => {
        this.predicates.push(row => values.includes(row[field]));
        return this;
      }
    };
  }

  and(fn) {
    this.filters.push(fn);
    return this;
  }

  filter(fn) {
    return this.and(fn);
  }

  async toArray() {
    const rows = await this.table.toArray();
    return rows.filter(row =>
      (this.predicates.length === 0 || this.predicates.some(p => p(row))) &&
      this.filters.every(f => f(row))
    );
  }

  async first() {
    const rows = await this.toArray();
    return rows[0];
  }

  async count() {
    return (await this.toArray()).length;
  }

  async sortBy(field) {
    const rows = await this.toArray();
    return rows.sort((a, b) => (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0));
  }

  async modify(changes) {
    const rows = await this.toArray();
    for (const row of rows) await this.table.update(row.id, changes);
    return rows.length;
  }

  async delete() {
    const rows = await this.toArray();
    for (const row of rows) await this.table.delete(row.id);
    return rows.length;
  }
}

class Table {
  constructor(name) {
    this.name = name;
  }

  async toArray() {
    const records = await sqlite.getAllAsync(`SELECT id, data FROM "${this.name}" ORDER BY id`);
    return records.map(toRow);
  }

  async get(id) {
    const record = await sqlite.getFirstAsync(`SELECT id, data FROM "${this.name}" WHERE id = ?`, Number(id));
    return toRow(record) || undefined;
  }

  async add(obj) {
    if (obj && obj.id != null) {
      await sqlite.runAsync(`INSERT INTO "${this.name}" (id, data) VALUES (?, ?)`, Number(obj.id), serialize(obj));
      return Number(obj.id);
    }
    const res = await sqlite.runAsync(`INSERT INTO "${this.name}" (data) VALUES (?)`, serialize(obj));
    return res.lastInsertRowId;
  }

  async put(obj) {
    if (obj && obj.id != null) {
      await sqlite.runAsync(`INSERT OR REPLACE INTO "${this.name}" (id, data) VALUES (?, ?)`, Number(obj.id), serialize(obj));
      return Number(obj.id);
    }
    return this.add(obj);
  }

  async bulkAdd(items) {
    const ids = [];
    for (const item of items) ids.push(await this.add(item));
    return ids[ids.length - 1];
  }

  async bulkPut(items) {
    const ids = [];
    for (const item of items) ids.push(await this.put(item));
    return ids[ids.length - 1];
  }

  async update(id, changes) {
    const existing = await this.get(id);
    if (!existing) return 0;
    await sqlite.runAsync(`UPDATE "${this.name}" SET data = ? WHERE id = ?`, serialize({ ...existing, ...changes }), Number(id));
    return 1;
  }

  async delete(id) {
    await sqlite.runAsync(`DELETE FROM "${this.name}" WHERE id = ?`, Number(id));
  }

  async bulkDelete(ids) {
    for (const id of ids) await this.delete(id);
  }

  async clear() {
    await sqlite.runAsync(`DELETE FROM "${this.name}"`);
  }

  async count() {
    const res = await sqlite.getFirstAsync(`SELECT COUNT(*) AS c FROM "${this.name}"`);
    return res?.c || 0;
  }

  where(field) {
    return {
      equals: (value) => new Collection(this, row => row[field] === value),
      anyOf: (values) => new Collection(this, row => values.includes(row[field])),
      above: (value) => new Collection(this, row => row[field] > value),
      below: (value) => new Collection(this, row => row[field] < value)
    };
  }

  filter(fn) {
    return new Collection(this).filter(fn);
  }

  orderBy(field) {
    const coll = new Collection(this);
    return {
      toArray: () => coll.sortBy(field),
      reverse: () => ({ toArray: async () => (await coll.sortBy(field)).reverse() })
    };
  }
}

export const db = {
  /**
   * Dexie-style db.transaction('rw', [tables] | ...tables, fn): runs fn in order.
   * Writes are individually durable; the callback is awaited so callers keep their ordering.
   */
  async transaction(...args) {
    const fn = args[args.length - 1];
    return fn();
  }
};

TABLES.forEach(name => {
  db[name] = new Table(name);
});

/**
 * Log an action to the immutable audit trail
 */
export async function logAudit(groupId, action, entity, entityId, details, actor = 'Treasurer') {
  try {
    return await db.audit_log.add({
      groupId: groupId || 1,
      action,
      entity,
      entityId: entityId || null,
      details: typeof details === 'object' ? JSON.stringify(details) : String(details),
      timestamp: new Date().toISOString(),
      actor
    });
  } catch (err) {
    console.error('Audit log failed:', err);
  }
}

/**
 * Reversal entry for correcting mistakes without deletion
 */
export async function reverseSaving(savingId, reason, actor = 'Treasurer') {
  const saving = await db.savings.get(savingId);
  if (!saving || saving.reversed) return false;

  await db.transaction('rw', db.savings, db.audit_log, async () => {
    await db.savings.update(savingId, {
      reversed: true,
      reversalReason: reason,
      reversedAt: new Date().toISOString()
    });

    await logAudit(
      saving.groupId || 1,
      'REVERSE_SAVING',
      'savings',
      savingId,
      { originalAmount: saving.amount, reason },
      actor
    );
  });

  return true;
}
