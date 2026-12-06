import Dexie from 'dexie';

export const db = new Dexie('SakhiNidhiDB');

db.version(1).stores({
  groups: '++id, name, village, synced',
  members: '++id, groupId, name, phone, role, active, synced',
  meetings: '++id, groupId, meetingDate, meetingNumber, locked, synced',
  attendance: '++id, meetingId, memberId, status, synced',
  savings: '++id, meetingId, memberId, date, synced, reversed',
  loans: '++id, groupId, memberId, status, dueDate, synced',
  repayments: '++id, loanId, memberId, meetingId, date, synced, reversed',
  fines: '++id, meetingId, memberId, date, synced',
  audit_log: '++id, groupId, action, entity, timestamp',
  sync_queue: '++id, table, recordId, action, payload, createdAt'
});

db.version(2).stores({
  groups: '++id, name, village, synced',
  members: '++id, groupId, name, phone, role, active, ckycStatus, synced',
  meetings: '++id, groupId, meetingDate, meetingNumber, locked, synced',
  attendance: '++id, meetingId, memberId, status, synced',
  savings: '++id, groupId, meetingId, memberId, date, synced, reversed',
  loans: '++id, groupId, memberId, status, dueDate, synced',
  repayments: '++id, groupId, loanId, memberId, meetingId, date, synced, reversed',
  fines: '++id, groupId, meetingId, memberId, date, synced',
  audit_log: '++id, groupId, action, entity, timestamp',
  sync_queue: '++id, table, recordId, action, payload, createdAt'
});

db.version(3).stores({
  groups: '++id, name, village, synced, syncId',
  members: '++id, groupId, name, phone, role, active, ckycStatus, synced, syncId',
  meetings: '++id, groupId, meetingDate, meetingNumber, locked, synced, syncId',
  attendance: '++id, meetingId, memberId, status, synced, syncId',
  savings: '++id, groupId, meetingId, memberId, date, synced, reversed, syncId',
  loans: '++id, groupId, memberId, status, dueDate, synced, syncId',
  repayments: '++id, groupId, loanId, memberId, meetingId, date, synced, reversed, syncId',
  fines: '++id, groupId, meetingId, memberId, date, synced, syncId',
  audit_log: '++id, groupId, action, entity, timestamp, syncId',
  sync_queue: '++id, table, recordId, action, payload, createdAt'
});

const CORE_TABLES = ['groups', 'members', 'meetings', 'attendance', 'savings', 'loans', 'repayments', 'fines', 'audit_log'];
const dbChangeListeners = new Set();
const pendingTxChanges = new WeakMap();

function notifyDbChange(table, action) {
  for (const listener of dbChangeListeners) {
    try {
      listener({ table, action });
    } catch (err) {
      console.error('DB change listener error:', err);
    }
  }
}

function scheduleDbNotify(table, action) {
  if (dbChangeListeners.size === 0) return;
  const tx = Dexie.currentTransaction;
  if (tx && typeof tx.on === 'function') {
    let tableMap = pendingTxChanges.get(tx);
    if (!tableMap) {
      tableMap = new Map();
      pendingTxChanges.set(tx, tableMap);
      tx.on('complete', () => {
        for (const [changedTable, changedAction] of tableMap.entries()) {
          notifyDbChange(changedTable, changedAction);
        }
      });
    }
    tableMap.set(table, action);
  } else {
    queueMicrotask(() => notifyDbChange(table, action));
  }
}

for (const tableName of CORE_TABLES) {
  const table = db[tableName];
  if (table && typeof table.hook === 'function') {
    table.hook('creating', (_primaryKey, obj) => {
      if (obj.synced !== true) obj.synced = false;
      scheduleDbNotify(tableName, 'creating');
    });
    table.hook('updating', (modifications) => {
      const metadataOnly = Object.keys(modifications).every((key) =>
        ['syncId', 'synced', 'syncedAt', 'syncUpdatedAt'].includes(key)
      );
      if (!metadataOnly && modifications.synced !== true) modifications.synced = false;
      scheduleDbNotify(tableName, 'updating');
      return modifications;
    });
    table.hook('deleting', () => {
      scheduleDbNotify(tableName, 'deleting');
    });
  }
}

/**
 * Subscribe to committed database mutations across core SHG tables.
 * Returns an unsubscribe function.
 */
export function subscribeDbChanges(listener) {
  if (typeof listener !== 'function') return () => {};
  dbChangeListeners.add(listener);
  return () => {
    dbChangeListeners.delete(listener);
  };
}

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

