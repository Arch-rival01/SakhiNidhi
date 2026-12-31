import { getDatabase, getAppSetting, setAppSetting, subscribeLocalDbMutations } from './db';
import { deleteSecret, getSecret, saveSecret } from './secureStorage';
import * as FileSystem from 'expo-file-system';
import { isSupabaseConfigured, supabase } from './supabase';
import { protectMemberPayload, unprotectMemberPayload } from './financeCrypto';
import { normalizeRole } from '../constants/demoAccess';

const GROUP_SYNC_ID = 'group:123456';
const LOCAL_GROUP_ID = 1;
const FINANCIAL_MEMBER_COLUMNS = [
  'aadhaar_number',
  'pan_number',
  'account_number',
  'ckyc_number',
  'bank_name',
  'ifsc_code',
  'photo_doc',
  'aadhaar_doc',
  'pan_doc',
  'signature_doc',
  'bank_passbook_doc'
];
const TABLES = ['groups', 'members', 'meetings', 'loans', 'attendance', 'savings', 'repayments', 'fines', 'audit_log'];
const RELATIONSHIPS = {
  members: { groupId: ['groups', 'group_id'] },
  meetings: { groupId: ['groups', 'group_id'] },
  attendance: { meetingId: ['meetings', 'meeting_id'], memberId: ['members', 'member_id'] },
  savings: { groupId: ['groups', 'group_id'], meetingId: ['meetings', 'meeting_id'], memberId: ['members', 'member_id'] },
  loans: { groupId: ['groups', 'group_id'], memberId: ['members', 'member_id'] },
  repayments: {
    groupId: ['groups', 'group_id'],
    loanId: ['loans', 'loan_id'],
    memberId: ['members', 'member_id'],
    meetingId: ['meetings', 'meeting_id']
  },
  fines: { groupId: ['groups', 'group_id'], meetingId: ['meetings', 'meeting_id'], memberId: ['members', 'member_id'] },
  audit_log: { groupId: ['groups', 'group_id'] }
};
const listeners = new Set();
const missingRelationWarnings = new Set();
let activeSync = null;
let syncRequested = false;
let localDemoMode = false;
let mobileSyncActive = false;
let mobileRealtimeTimer = null;
let mobileRealtimeAvailable = false;
let mobileRealtimeChannel = null;
let mobileUnauthorizedCallback = null;
let mobileMutationUnsub = null;
let mobilePushDebounceTimer = null;

function notifySyncedChanges() {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.error('Mobile sync listener failed.', error);
    }
  }
}

export function subscribeMobileSyncChanges(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setMobileLocalDemoMode(enabled) {
  localDemoMode = Boolean(enabled);
}

let financialAccessCache = null;

async function loadFinancialAccess(force = false) {
  if (financialAccessCache && !force) return financialAccessCache;
  const [storedRole, storedCanView, storedKey] = await Promise.all([
    getAppSetting('member_role'),
    getAppSetting('can_view_financials'),
    getSecret('financial_key')
  ]);
  const role = normalizeRole(storedRole);
  const financialKey = role === 'member' ? null : (storedKey || null);
  financialAccessCache = {
    role,
    canViewFinancials: role !== 'member' && storedCanView === '1' && Boolean(financialKey),
    financialKey
  };
  return financialAccessCache;
}

export async function getSharedGroupAccess() {
  return loadFinancialAccess(true);
}

async function saveFinancialAccess(role, financialKey) {
  const normalizedRole = normalizeRole(role);
  const key = normalizedRole === 'member' ? null : (financialKey || null);
  await setAppSetting('member_role', normalizedRole);
  await setAppSetting('can_view_financials', normalizedRole !== 'member' && Boolean(key) ? '1' : '0');
  if (key) {
    await saveSecret('financial_key', key);
  } else {
    await deleteSecret('financial_key');
  }
  financialAccessCache = {
    role: normalizedRole,
    canViewFinancials: normalizedRole !== 'member' && Boolean(key),
    financialKey: key
  };
  return financialAccessCache;
}

async function setImporting(db, importing) {
  await db.runAsync('UPDATE sync_control SET importing = ? WHERE id = 1;', [importing ? 1 : 0]);
}

async function sanitizeMemberCache(db, selfMemberSyncId) {
  const selfRows = selfMemberSyncId
    ? await db.getAllAsync(
        'SELECT id FROM members WHERE group_id = ? AND sync_id = ? LIMIT 1;',
        [LOCAL_GROUP_ID, selfMemberSyncId]
      )
    : [];
  const selfMemberId = selfRows[0]?.id ?? null;
  await setImporting(db, true);
  try {
    if (selfMemberId === null) {
      for (const table of ['attendance', 'savings', 'loans', 'repayments', 'fines']) {
        await db.runAsync(`DELETE FROM ${table};`);
      }
    } else {
      for (const table of ['attendance', 'savings', 'loans', 'fines']) {
        await db.runAsync(
          `DELETE FROM ${table} WHERE member_id IS NULL OR member_id <> ?;`,
          [selfMemberId]
        );
      }
      await db.runAsync(
        `DELETE FROM repayments
         WHERE (member_id IS NULL OR member_id <> ?)
           AND loan_id NOT IN (SELECT id FROM loans WHERE member_id = ?);`,
        [selfMemberId, selfMemberId]
      );
    }

    await db.runAsync(
      `UPDATE members SET
        guardian_name = NULL, phone = NULL, dob = NULL, gender = NULL,
        address = NULL, village = NULL, aadhaar_number = NULL, pan_number = NULL,
        has_no_pan = 0, bank_name = NULL, account_number = NULL, ifsc_code = NULL,
        ckyc_number = NULL, ckyc_status = 'pending', photo_doc = NULL,
        aadhaar_doc = NULL, pan_doc = NULL, signature_doc = NULL,
        bank_passbook_doc = NULL, is_sachiv_verified = 0, verified_by = NULL,
        verified_at = NULL, synced = 1
       WHERE group_id = ? AND (sync_id IS NULL OR sync_id <> ?);`,
      [LOCAL_GROUP_ID, selfMemberSyncId || '']
    );
    await db.runAsync(
      'UPDATE meetings SET total_attendance = 0, total_savings = 0, total_repayments = 0 WHERE group_id = ?;',
      [LOCAL_GROUP_ID]
    );
    await db.runAsync('DELETE FROM audit_log;');
  } finally {
    await setImporting(db, false);
  }
}

export async function clearUnverifiedMemberCache() {
  const db = await getDatabase();
  await sanitizeMemberCache(db, null);
}

async function refreshMemberNameRoster(db, groupId, selfMemberSyncId) {
  let { data: roster, error } = await supabase
    .from('member_roster')
    .select('sync_id,name,role,active,updated_at')
    .eq('group_id', groupId)
    .eq('active', true)
    .order('name', { ascending: true });
  if (error && /role/i.test(error.message || '')) {
    const fallback = await supabase
      .from('member_roster')
      .select('sync_id,name,active,updated_at')
      .eq('group_id', groupId)
      .eq('active', true)
      .order('name', { ascending: true });
    roster = fallback.data;
    error = fallback.error;
  }
  if (error) throw new Error(error.message || 'Unable to load the member name list.');

  let changed = false;
  await setImporting(db, true);
  try {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        'UPDATE members SET active = 0, synced = 1 WHERE group_id = ? AND sync_id <> ?;',
        [LOCAL_GROUP_ID, selfMemberSyncId]
      );
      for (const member of roster || []) {
        if (member.sync_id === selfMemberSyncId) continue;
        const memberRole = member.role || 'सदस्य';
        const existing = await db.getFirstAsync(
          'SELECT id, name, role, active FROM members WHERE group_id = ? AND sync_id = ? LIMIT 1;',
          [LOCAL_GROUP_ID, member.sync_id]
        );
        if (existing) {
          if (
            existing.name !== member.name ||
            existing.role !== memberRole ||
            Number(existing.active) !== 1
          ) {
            changed = true;
          }
          await db.runAsync(
            `UPDATE members SET name = ?, role = ?, active = 1,
               sync_updated_at = ?, synced = 1
             WHERE id = ?;`,
            [member.name, memberRole, member.updated_at || null, existing.id]
          );
        } else {
          changed = true;
          await db.runAsync(
            `INSERT INTO members (group_id, name, role, active, sync_id, sync_updated_at, synced)
             VALUES (?, ?, ?, 1, ?, ?, 1);`,
            [LOCAL_GROUP_ID, member.name, memberRole, member.sync_id, member.updated_at || null]
          );
        }
      }
    });
  } finally {
    await setImporting(db, false);
  }
  return changed;
}

function createDeviceId() {
  const random = globalThis.crypto?.randomUUID?.();
  return random || `mobile-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function getDeviceId() {
  let deviceId = await getSecret('sync_device_id');
  if (!deviceId) {
    deviceId = createDeviceId();
    await saveSecret('sync_device_id', deviceId);
  }
  return deviceId;
}

async function columnsForRecord(table, row) {
  if (table === 'groups') {
    return {
      name: row.name,
      village: row.village,
      meeting_day: row.meeting_day,
      weekly_saving: row.weekly_saving,
      interest_rate: row.interest_rate,
      late_fine: row.late_fine,
      max_loan_multiple: row.max_loan_multiple,
      created_at: row.created_at
    };
  }
  if (table === 'members') {
    const fields = [
      'name', 'guardian_name', 'phone', 'role', 'avatar_color', 'dob', 'gender', 'address', 'village',
      'aadhaar_number', 'pan_number', 'has_no_pan', 'bank_name', 'account_number', 'ifsc_code',
      'ckyc_number', 'ckyc_status', 'photo_doc', 'aadhaar_doc', 'pan_doc', 'signature_doc',
      'bank_passbook_doc', 'is_sachiv_verified', 'verified_by', 'verified_at', 'active', 'joined_date'
    ];
    const mapped = Object.fromEntries(fields.filter((key) => row[key] !== undefined).map((key) => [key, row[key]]));
    for (const field of ['has_no_pan', 'is_sachiv_verified', 'active']) {
      if (mapped[field] != null) mapped[field] = Boolean(Number(mapped[field]));
    }
    for (const field of ['photo_doc', 'aadhaar_doc', 'pan_doc', 'signature_doc', 'bank_passbook_doc']) {
      const uri = mapped[field];
      if (typeof uri !== 'string' || !/^(file|content):\/\//i.test(uri)) continue;
      const extension = uri.split(/[?#]/)[0].split('.').pop()?.toLowerCase();
      const mimeType = {
        png: 'image/png',
        webp: 'image/webp',
        heic: 'image/heic',
        heif: 'image/heif'
      }[extension] || 'image/jpeg';
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64
      });
      mapped[field] = `data:${mimeType};base64,${base64}`;
    }
    return mapped;
  }
  if (table === 'meetings') {
    return {
      meeting_number: row.meeting_number,
      meeting_date: row.date,
      is_locked: row.status === 'locked',
      locked_at: row.locked_at ?? null
    };
  }
  if (table === 'attendance') {
    return { status: row.status, date: row.date ?? null };
  }
  if (table === 'savings') {
    return {
      amount: row.amount,
      date: row.date,
      reversed: Boolean(row.reversed),
      reversal_reason: row.reversal_reason ?? null,
      reversed_at: row.reversed_at ?? null
    };
  }
  if (table === 'loans') {
    return {
      principal: row.principal,
      purpose: row.purpose ?? null,
      interest_rate: row.interest_rate,
      tenure_months: row.tenure_months,
      status: row.status,
      disbursed_date: row.disbursed_date,
      due_date: row.due_date ?? null
    };
  }
  if (table === 'repayments') {
    return {
      amount: row.amount,
      principal_paid: row.principal_paid,
      interest_paid: row.interest_paid,
      fine_paid: row.fine_paid || 0,
      date: row.date,
      reversed: Boolean(row.reversed)
    };
  }
  if (table === 'fines') {
    return { amount: row.amount, reason: row.reason ?? '', date: row.date };
  }
  return {
    action: row.action,
    entity: row.table_name || '',
    entity_id: row.record_id ?? null,
    details: row.details ?? '',
    actor: row.actor || 'Treasurer',
    timestamp: row.timestamp
  };
}

async function getGroupRows(db, groupId) {
  const result = {};
  for (const table of TABLES) result[table] = await db.getAllAsync(`SELECT * FROM ${table};`);
  const groupIds = new Set(result.groups.filter((row) => Number(row.id) === groupId).map((row) => Number(row.id)));
  const memberIds = new Set(result.members.filter((row) => groupIds.has(Number(row.group_id))).map((row) => Number(row.id)));
  const meetingIds = new Set(result.meetings.filter((row) => groupIds.has(Number(row.group_id))).map((row) => Number(row.id)));
  const loanIds = new Set(result.loans.filter((row) => groupIds.has(Number(row.group_id))).map((row) => Number(row.id)));

  result.groups = result.groups.filter((row) => groupIds.has(Number(row.id)));
  result.members = result.members.filter((row) => groupIds.has(Number(row.group_id)));
  result.meetings = result.meetings.filter((row) => groupIds.has(Number(row.group_id)));
  result.loans = result.loans.filter((row) => groupIds.has(Number(row.group_id)));
  result.attendance = result.attendance.filter((row) => meetingIds.has(Number(row.meeting_id)) || memberIds.has(Number(row.member_id)));
  result.savings = result.savings.filter((row) => meetingIds.has(Number(row.meeting_id)) || memberIds.has(Number(row.member_id)));
  result.repayments = result.repayments.filter((row) => loanIds.has(Number(row.loan_id)) || memberIds.has(Number(row.member_id)));
  result.fines = result.fines.filter((row) => meetingIds.has(Number(row.meeting_id)) || memberIds.has(Number(row.member_id)));
  result.audit_log = result.audit_log.filter((row) => groupIds.has(Number(row.group_id)));
  return result;
}

async function assignSyncIds(db, rows, groupId) {
  const deviceId = await getDeviceId();
  const maps = {};
  await setImporting(db, true);
  try {
    for (const table of TABLES) {
      maps[table] = new Map();
      for (const row of rows[table]) {
        const syncId = table === 'groups'
          ? GROUP_SYNC_ID
          : row.sync_id || (Number(row.synced) === 1
            ? `legacy:${table}:${row.id}`
            : `${deviceId}:${table}:${row.id}`);
        if (row.sync_id !== syncId) {
          await db.runAsync(`UPDATE ${table} SET sync_id = ? WHERE id = ?;`, [syncId, row.id]);
          row.sync_id = syncId;
        }
        maps[table].set(String(row.id), syncId);
      }
    }
  } finally {
    await setImporting(db, false);
  }
  maps.groups.set(String(groupId), GROUP_SYNC_ID);
  return maps;
}

async function makeSyncRecord(table, row, idMaps, groupId) {
  let payload = await columnsForRecord(table, row);
  if (table === 'members') {
    const access = await loadFinancialAccess();
    payload = await protectMemberPayload(
      payload,
      access.canViewFinancials ? access.financialKey : null,
      groupId
    );
  }
  const refs = {};
  for (const [field, [targetTable, localField]] of Object.entries(RELATIONSHIPS[table] || {})) {
    const localId = row[localField];
    if (field === 'groupId') {
      refs[field] = GROUP_SYNC_ID;
    } else if (localId == null || Number(localId) === 0) {
      refs[field] = null;
    } else {
      const relatedSyncId = idMaps[targetTable].get(String(localId));
      if (!relatedSyncId) throw new Error(`Missing ${targetTable} sync link for ${table} record ${row.id}.`);
      refs[field] = relatedSyncId;
    }
  }
  return { tableName: table, syncId: row.sync_id, payload, refs, groupId };
}

function referencesUnsyncedMember(table, row, memberRows) {
  const relation = RELATIONSHIPS[table];
  if (!relation?.memberId) return false;
  const localMemberId = row[relation.memberId[1]];
  if (localMemberId == null || Number(localMemberId) === 0) return false;
  const member = memberRows.find((item) => Number(item.id) === Number(localMemberId));
  return !member || Number(member.synced) !== 1 || !member.sync_id;
}

function splitBatches(records) {
  const maxBytes = 6 * 1024 * 1024;
  const batches = [];
  let batch = [];
  let bytes = 2;
  for (const record of records) {
    const recordBytes = JSON.stringify(record).length + 1;
    if (recordBytes > 8 * 1024 * 1024) {
      throw new Error('An attached document is too large to sync. Please choose a smaller image.');
    }
    if (batch.length && (batch.length >= 100 || bytes + recordBytes > maxBytes)) {
      batches.push(batch);
      batch = [];
      bytes = 2;
    }
    batch.push(record);
    bytes += recordBytes;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

async function findLocalRef(db, table, syncId, refCache = null) {
  if (!syncId) return null;
  const cacheKey = `${table}:${syncId}`;
  if (refCache?.has(cacheKey)) {
    return refCache.get(cacheKey);
  }
  const found = await db.getFirstAsync(`SELECT id FROM ${table} WHERE sync_id = ?;`, [syncId]);
  if (found && refCache) {
    refCache.set(cacheKey, found);
  }
  return found;
}

async function mapRemoteRecord(db, record, groupId, refCache = null) {
  const table = record.table_name;
  const payload = record.payload || {};
  const values = { ...payload };
  delete values.id;
  delete values.synced_at;
  const localFields = {
    groups: {},
    members: { groupId: 'group_id' },
    meetings: { groupId: 'group_id' },
    attendance: { meetingId: 'meeting_id', memberId: 'member_id' },
    savings: { groupId: 'group_id', meetingId: 'meeting_id', memberId: 'member_id' },
    loans: { groupId: 'group_id', memberId: 'member_id' },
    repayments: { groupId: 'group_id', loanId: 'loan_id', memberId: 'member_id', meetingId: 'meeting_id' },
    fines: { groupId: 'group_id', meetingId: 'meeting_id', memberId: 'member_id' },
    audit_log: { groupId: 'group_id' }
  }[table];

  if (table === 'meetings') {
    values.date = payload.meeting_date;
    values.status = payload.is_locked ? 'locked' : 'open';
    values.locked_at = payload.locked_at ?? null;
    delete values.meeting_date;
    delete values.is_locked;
  } else if (table === 'audit_log') {
    values.table_name = payload.entity ?? payload.table_name ?? null;
    values.record_id = payload.entity_id ?? payload.record_id ?? null;
    delete values.entity;
    delete values.entity_id;
  }
  if (!localFields) return null;

  for (const [field, localColumn] of Object.entries(localFields)) {
    if (!(field in (record.refs || {}))) continue;
    if (field === 'groupId') {
      values[localColumn] = groupId;
    } else if (!record.refs[field]) {
      values[localColumn] = null;
    } else {
      const targetTable = RELATIONSHIPS[table][field][0];
      const related = await findLocalRef(db, targetTable, record.refs[field], refCache);
      if (!related) {
        const warningKey = `${table}:${targetTable}`;
        if (!missingRelationWarnings.has(warningKey)) {
          missingRelationWarnings.add(warningKey);
          console.warn(
            `Skipping ${table} records whose ${targetTable} parent was never synced to this SHG.`
          );
        }
        return null;
      }
      values[localColumn] = related.id;
    }
  }

  if (table !== 'groups' && table !== 'attendance') values.group_id = groupId;
  for (const [column, value] of Object.entries(values)) {
    if (typeof value === 'boolean') values[column] = value ? 1 : 0;
  }
  return values;
}

const tableColumnsCache = new WeakMap();

async function getTableColumns(db, table) {
  let dbCache = tableColumnsCache.get(db);
  if (!dbCache) {
    dbCache = new Map();
    tableColumnsCache.set(db, dbCache);
  }
  if (dbCache.has(table)) return dbCache.get(table);
  try {
    const rows = await db.getAllAsync(`PRAGMA table_info(${table});`);
    const cols = new Set((rows || []).map((r) => String(r.name || '').toLowerCase()).filter(Boolean));
    if (cols.size > 0) {
      dbCache.set(table, cols);
      return cols;
    }
  } catch {
    // Fall back to unfiltered entries if PRAGMA is unavailable
  }
  return null;
}

async function applyRemoteRecord(db, record, groupId, options = {}) {
  const { skipImportingToggle = false, access: providedAccess = null, refCache = null } = options;
  const table = record.table_name;
  if (!TABLES.includes(table)) return false;
  const existing = await db.getFirstAsync(
    `SELECT id, synced, sync_updated_at FROM ${table} WHERE sync_id = ?;`,
    [record.sync_id]
  );
  if (
    existing?.sync_updated_at &&
    record.updated_at &&
    existing.sync_updated_at >= record.updated_at
  ) return false;
  if (existing && Number(existing.synced) === 0) return false;

  if (!skipImportingToggle) await setImporting(db, true);
  try {
    if (record.payload?._deleted) {
      if (existing) await db.runAsync(`DELETE FROM ${table} WHERE id = ?;`, [existing.id]);
      return Boolean(existing);
    }
    const access = providedAccess || await loadFinancialAccess();
    const incomingRecord = table === 'members'
      ? {
          ...record,
          payload: await unprotectMemberPayload(
            record.payload || {},
            access.canViewFinancials ? access.financialKey : null,
            groupId
          )
        }
      : record;
    const values = await mapRemoteRecord(db, incomingRecord, groupId, refCache);
    if (!values) return false;
    if (table === 'members' && !access.canViewFinancials) {
      for (const column of FINANCIAL_MEMBER_COLUMNS) values[column] = null;
    }
    values.sync_id = record.sync_id;
    values.sync_updated_at = record.updated_at || null;
    values.synced = 1;
    const allowedColumns = await getTableColumns(db, table);
    const entries = Object.entries(values).filter(
      ([column, value]) => value !== undefined && (!allowedColumns || allowedColumns.has(column.toLowerCase()))
    );
    if (existing) {
      const assignments = entries.map(([column]) => `${column} = ?`).join(', ');
      await db.runAsync(
        `UPDATE ${table} SET ${assignments} WHERE id = ?;`,
        [...entries.map(([, value]) => value), existing.id]
      );
      if (refCache) refCache.set(`${table}:${record.sync_id}`, { id: existing.id });
    } else {
      const columns = entries.map(([column]) => column).join(', ');
      const placeholders = entries.map(() => '?').join(', ');
      const insertRes = await db.runAsync(
        `INSERT INTO ${table} (${columns}) VALUES (${placeholders});`,
        entries.map(([, value]) => value)
      );
      if (refCache && insertRes?.lastInsertRowId) {
        refCache.set(`${table}:${record.sync_id}`, { id: insertRes.lastInsertRowId });
      }
    }
    return true;
  } finally {
    if (!skipImportingToggle) await setImporting(db, false);
  }
}

export async function joinSharedGroup(shgCode, pin, roleOptions = {}) {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.');
  }
  const requestedRole = normalizeRole(roleOptions.role);
  const requestBody = {
    shgCode: String(shgCode).trim(),
    pin: String(pin),
    role: requestedRole
  };
  if (requestedRole !== 'member') {
    requestBody.roleId = String(roleOptions.roleId || '').trim();
    requestBody.rolePassword = String(roleOptions.rolePassword || '');
  } else {
    requestBody.memberName = String(roleOptions.memberName || '').trim();
    requestBody.memberPin = String(roleOptions.memberPin || '');
  }
  const { data: result, error: joinError } = await supabase.functions.invoke('join-group', {
    body: requestBody
  });
  if (joinError) {
    let message = joinError.message || 'Unable to join this SHG.';
    const response = joinError.context;
    if (response && typeof response.clone === 'function') {
      try {
        const body = await response.clone().json();
        if (typeof body?.error === 'string') message = body.error;
      } catch (error) {
        console.warn('Unable to read the join-group error response.', error.message);
      }
    }
    throw new Error(message);
  }
  if (!result?.email || !result?.tokenHash || !result?.group) {
    throw new Error(result?.error || 'Unable to join this SHG.');
  }
  const { data: otpData, error: authError } = await supabase.auth.verifyOtp({
    token_hash: result.tokenHash,
    type: 'magiclink'
  });
  if (authError) throw new Error(authError.message || 'Unable to establish SHG access.');
  if (otpData?.session?.access_token && typeof supabase.realtime?.setAuth === 'function') {
    supabase.realtime.setAuth(otpData.session.access_token);
  }
  setMobileLocalDemoMode(false);

  const grantedRole = normalizeRole(result.role || requestedRole);
  if (grantedRole === 'member' && !result.memberSyncId) {
    throw new Error('Member sign-in was not linked to a roster record.');
  }
  const access = await saveFinancialAccess(grantedRole, result.financialKey);
  const db = await getDatabase();
  if (grantedRole === 'member') {
    await setAppSetting('self_member_sync_id', result.memberSyncId);
    await setAppSetting('verified_self_member_sync_id', result.memberSyncId);
    if (result.selfMember?.syncId) {
      await setImporting(db, true);
      try {
        const existingSelf = await db.getFirstAsync(
          'SELECT id FROM members WHERE group_id = ? AND sync_id = ? LIMIT 1;',
          [LOCAL_GROUP_ID, result.selfMember.syncId]
        );
        if (existingSelf) {
          await db.runAsync(
            'UPDATE members SET name = ?, role = ?, active = 1, synced = 1 WHERE id = ?;',
            [result.selfMember.name || 'Member', result.selfMember.role || 'सदस्य', existingSelf.id]
          );
        } else {
          await db.runAsync(
            `INSERT INTO members (group_id, name, role, active, sync_id, synced)
             VALUES (?, ?, ?, 1, ?, 1);`,
            [LOCAL_GROUP_ID, result.selfMember.name || 'Member', result.selfMember.role || 'सदस्य', result.selfMember.syncId]
          );
        }
      } finally {
        await setImporting(db, false);
      }
    }
    await sanitizeMemberCache(db, result.memberSyncId);
  } else {
    await setAppSetting('self_member_sync_id', null);
    await setAppSetting('verified_self_member_sync_id', null);
  }
  const group = {
    ...result.group,
    role: grantedRole,
    canViewFinancials: access.canViewFinancials
  };
  await setImporting(db, true);
  try {
    const existing = await db.getFirstAsync('SELECT id FROM groups WHERE id = ?;', [LOCAL_GROUP_ID]);
    if (existing) {
      await db.runAsync(`
        UPDATE groups
        SET name = ?, village = ?, meeting_day = ?, weekly_saving = ?,
            interest_rate = ?, late_fine = ?, max_loan_multiple = ?,
            sync_id = ?, synced = 1
        WHERE id = ?;
      `, [
        group.name, group.village, group.meetingDay, group.weeklySaving,
        group.interestRate, group.lateFine, group.maxLoanMultiple, GROUP_SYNC_ID, LOCAL_GROUP_ID
      ]);
    } else {
      await db.runAsync(`
        INSERT INTO groups (id, name, village, meeting_day, weekly_saving, interest_rate,
          late_fine, max_loan_multiple, sync_id, synced)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1);
      `, [
        LOCAL_GROUP_ID, group.name, group.village, group.meetingDay, group.weeklySaving,
        group.interestRate, group.lateFine, group.maxLoanMultiple, GROUP_SYNC_ID
      ]);
    }
  } finally {
    await setImporting(db, false);
  }
  await deleteSecret('auth_token');
  await setAppSetting('sync_group_id', String(LOCAL_GROUP_ID));
  await setAppSetting('shg_code', String(shgCode));
  await setAppSetting(`sync_cursor_${LOCAL_GROUP_ID}`, null);
  return group;
}

export async function setMemberAccessPin(memberId, memberPin) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!/^\d{6,12}$/.test(String(memberPin || ''))) {
    throw new Error('Member PIN must contain 6–12 digits.');
  }
  const syncResult = await syncMobileWithCloud();
  if (!syncResult.success) throw new Error(syncResult.error || 'Could not sync the member before setting its PIN.');

  const db = await getDatabase();
  const member = await db.getFirstAsync(
    'SELECT sync_id FROM members WHERE id = ? AND group_id = ? AND COALESCE(active, 1) = 1;',
    [Number(memberId), LOCAL_GROUP_ID]
  );
  if (!member?.sync_id) throw new Error('Sync the member record before setting its PIN.');

  const { error } = await supabase.functions.invoke('join-group', {
    body: {
      action: 'set_member_pin',
      memberSyncId: member.sync_id,
      memberPin: String(memberPin)
    }
  });
  if (error) {
    let message = error.message || 'Unable to set this member PIN.';
    const response = error.context;
    if (response && typeof response.clone === 'function') {
      try {
        const body = await response.clone().json();
        if (typeof body?.error === 'string') message = body.error;
      } catch (readError) {
        console.warn('Unable to read the member PIN response.', readError.message);
      }
    }
    throw new Error(message);
  }
}

export async function getRoleCredentialsSummary() {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke('join-group', {
    body: { action: 'list_role_credentials' }
  });
  if (error) {
    let message = error.message || 'Unable to load role credentials.';
    const response = error.context;
    if (response && typeof response.clone === 'function') {
      try {
        const body = await response.clone().json();
        if (typeof body?.error === 'string') message = body.error;
      } catch {}
    }
    throw new Error(message);
  }
  return data?.credentials || [];
}

export async function setRoleCredentials(targetRole, loginId, rolePassword) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const cleanRole = normalizeRole(targetRole);
  const cleanId = String(loginId || '').trim();
  const cleanPassword = String(rolePassword || '');
  if (cleanRole !== 'treasurer' && cleanRole !== 'sachiv') {
    throw new Error('Target role must be treasurer or sachiv.');
  }
  if (cleanId.length < 3) {
    throw new Error('Role ID must be at least 3 characters.');
  }
  if (cleanPassword.length < 6) {
    throw new Error('Role password must be at least 6 characters.');
  }

  const { data, error } = await supabase.functions.invoke('join-group', {
    body: {
      action: 'set_role_credentials',
      targetRole: cleanRole,
      loginId: cleanId,
      rolePassword: cleanPassword
    }
  });
  if (error) {
    let message = error.message || 'Unable to save role credentials.';
    const response = error.context;
    if (response && typeof response.clone === 'function') {
      try {
        const body = await response.clone().json();
        if (typeof body?.error === 'string') message = body.error;
      } catch {}
    }
    throw new Error(message);
  }
  return data;
}

export async function clearSharedGroupAuthorization() {
  setMobileLocalDemoMode(false);
  financialAccessCache = null;
  await deleteSecret('auth_token');
  await deleteSecret('financial_key');
  await setAppSetting('sync_group_id', null);
  await setAppSetting('shg_code', null);
  await setAppSetting('member_role', null);
  await setAppSetting('can_view_financials', null);
  await setAppSetting('self_member_sync_id', null);
  await setAppSetting('verified_self_member_sync_id', null);
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }
}

export async function hasSharedGroupAuthorization() {
  if (!supabase) return false;
  const [{ data: { session } }, groupId, storedRole] = await Promise.all([
    supabase.auth.getSession().catch(() => ({ data: { session: null } })),
    getAppSetting('sync_group_id'),
    getAppSetting('member_role')
  ]);
  if (groupId !== String(LOCAL_GROUP_ID)) return false;
  if (session?.access_token && typeof supabase.realtime?.setAuth === 'function') {
    supabase.realtime.setAuth(session.access_token);
  }
  // Keep user signed in across app restarts/offline periods until explicit Logout.
  return Boolean(session || storedRole);
}

export async function getPendingSyncCount() {
  const db = await getDatabase();
  const access = await loadFinancialAccess();
  let total = 0;
  for (const table of TABLES) {
    if (table === 'members' && access.role === 'member') continue;
    const result = await db.getFirstAsync(`SELECT COUNT(*) AS count FROM ${table} WHERE synced = 0;`);
    total += Number(result?.count) || 0;
  }
  return total;
}

export async function syncMobileWithCloud() {
  if (localDemoMode) {
    return { success: false, demoMode: true, error: 'Cloud sync is disabled in local demo mode.' };
  }
  if (activeSync) {
    syncRequested = true;
    return activeSync;
  }
  activeSync = performSync();
  try {
    return await activeSync;
  } finally {
    const shouldRetry = syncRequested && mobileSyncActive;
    syncRequested = false;
    activeSync = null;
    if (shouldRetry) queueMicrotask(() => triggerMobileSync());
  }
}

async function triggerMobileSync() {
  try {
    const result = await syncMobileWithCloud();
    if (result.unauthorized) mobileUnauthorizedCallback?.();
  } catch (error) {
    console.warn('Mobile sync attempt failed.', error.message);
  }
}

function setMobileSyncInterval(intervalMs) {
  if (!mobileSyncActive) return;
  if (mobileRealtimeTimer) clearInterval(mobileRealtimeTimer);
  mobileRealtimeTimer = setInterval(triggerMobileSync, intervalMs);
}

async function connectMobileRealtimeSubscription() {
  const groupId = Number(await getAppSetting('sync_group_id'));
  if (!mobileSyncActive || !supabase || !Number.isSafeInteger(groupId) || groupId < 1 || mobileRealtimeChannel) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token && typeof supabase.realtime?.setAuth === 'function') {
      supabase.realtime.setAuth(session.access_token);
    }
  } catch {
    // Continue subscription with current client auth
  }
  mobileRealtimeChannel = supabase
    .channel(`mobile-sync-records-${groupId}`, {
      config: { broadcast: { self: false } }
    })
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'sync_records',
      filter: `group_id=eq.${groupId}`
    }, () => triggerMobileSync())
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'member_roster',
      filter: `group_id=eq.${groupId}`
    }, () => triggerMobileSync())
    .on('broadcast', { event: 'sync_ping' }, () => triggerMobileSync())
    .subscribe((status, error) => {
      mobileRealtimeAvailable = status === 'SUBSCRIBED';
      setMobileSyncInterval(mobileRealtimeAvailable ? 8000 : 2500);
      if (error || ['CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) {
        console.warn('Supabase Realtime is unavailable.', error?.message || status);
      }
    });
}

function scheduleLocalMobilePush() {
  if (!mobileSyncActive) return;
  if (mobilePushDebounceTimer) clearTimeout(mobilePushDebounceTimer);
  mobilePushDebounceTimer = setTimeout(() => {
    mobilePushDebounceTimer = null;
    triggerMobileSync();
  }, 250);
}

export function startMobileRealtimeSync(onUnauthorized) {
  stopMobileRealtimeSync();
  if (localDemoMode) return stopMobileRealtimeSync;
  mobileSyncActive = true;
  mobileUnauthorizedCallback = onUnauthorized;
  mobileMutationUnsub = subscribeLocalDbMutations(() => scheduleLocalMobilePush());
  setMobileSyncInterval(3000);
  triggerMobileSync();
  connectMobileRealtimeSubscription().catch((error) => {
    console.warn('Unable to subscribe to SHG Realtime.', error.message);
  });
  return stopMobileRealtimeSync;
}

export function stopMobileRealtimeSync() {
  mobileSyncActive = false;
  if (mobileRealtimeTimer) clearInterval(mobileRealtimeTimer);
  if (mobilePushDebounceTimer) clearTimeout(mobilePushDebounceTimer);
  if (mobileMutationUnsub) mobileMutationUnsub();
  if (mobileRealtimeChannel && supabase) supabase.removeChannel(mobileRealtimeChannel);
  mobileRealtimeChannel = null;
  mobileRealtimeTimer = null;
  mobilePushDebounceTimer = null;
  mobileMutationUnsub = null;
  mobileRealtimeAvailable = false;
  mobileUnauthorizedCallback = null;
}

async function performSync() {
  if (!isSupabaseConfigured || !supabase) {
    return { success: false, error: 'Supabase cloud sync is not configured.' };
  }
  let session;
  let sessionError;
  try {
    const result = await supabase.auth.getSession();
    session = result.data.session;
    sessionError = result.error;
  } catch (error) {
    return { success: false, error: error.message, unauthorized: true };
  }
  const groupId = Number(await getAppSetting('sync_group_id'));
  if (sessionError || !session || !Number.isSafeInteger(groupId) || groupId < 1) {
    return {
      success: false,
      error: sessionError?.message || 'Join the SHG before syncing.',
      unauthorized: true
    };
  }
  const { data: stillAuthorized, error: authorizationError } = await supabase.rpc(
    'check_shg_member_access',
    { p_group_id: groupId }
  );
  if (authorizationError) {
    return { success: false, error: authorizationError.message || 'Unable to verify SHG access.' };
  }
  if (!stillAuthorized) {
    try {
      await clearSharedGroupAuthorization();
    } catch (error) {
      console.error('Unable to clear revoked SHG access.', error);
    }
    return { success: false, error: 'SHG access was revoked. Sign in again.', unauthorized: true };
  }
  const db = await getDatabase();
  try {
    const access = await loadFinancialAccess();
    const selfMemberSyncId = access.role === 'member'
      ? await getAppSetting('self_member_sync_id')
      : null;
    if (access.role === 'member' && !selfMemberSyncId) {
      return { success: false, error: 'Member sign-in is not linked to a roster record.', unauthorized: true };
    }
    if (access.role === 'member') await sanitizeMemberCache(db, selfMemberSyncId);
    const rows = await getGroupRows(db, groupId);
    const idMaps = await assignSyncIds(db, rows, groupId);
    const pending = [];
    for (const table of TABLES) {
      for (const row of rows[table]) {
        // Normal members can push ONLY their own CKYC member record (never other
        // members, and never self-marking verified).
        if (table === 'members' && access.role === 'member') {
          if (row.sync_id !== selfMemberSyncId) continue;
        }
        // A normal member device may not push the member row that a savings,
        // attendance, loan, repayment, or fine record points at. Pushing such a
        // child would leave a dangling reference that breaks every other
        // device's pull, so wait until the member arrives from the cloud first.
        if (access.role === 'member' && referencesUnsyncedMember(table, row, rows.members)) {
          continue;
        }
        if (Number(row.synced) === 0) {
          const syncRecord = await makeSyncRecord(table, row, idMaps, groupId);
          if (table === 'members' && access.role === 'member') {
            syncRecord.payload.is_sachiv_verified = false;
            if (syncRecord.payload.ckyc_status === 'verified') {
              syncRecord.payload.ckyc_status = 'pending';
            }
          }
          pending.push(syncRecord);
        }
      }
    }

    for (const batch of splitBatches(pending)) {
      const updatedAt = new Date().toISOString();
      const rowsToUpsert = batch.map((record) => ({
        group_id: groupId,
        table_name: record.tableName,
        sync_id: record.syncId,
        payload: record.payload,
        refs: record.refs,
        updated_at: updatedAt
      }));
      const { data: pushedRows, error: pushError } = await supabase
        .from('sync_records')
        .upsert(rowsToUpsert, { onConflict: 'group_id,table_name,sync_id' })
        .select('updated_at');
      if (pushError) {
        if ([401, 403].includes(pushError.status)) {
          const error = new Error(pushError.message || 'Sync push failed.');
          error.unauthorized = true;
          throw error;
        }
        throw new Error(pushError.message || 'Sync push failed.');
      }
      const syncedAt = pushedRows?.[0]?.updated_at || updatedAt;
      for (const record of batch) {
        const row = rows[record.tableName].find((item) => item.sync_id === record.syncId);
        if (row) {
          await db.runAsync(
            `UPDATE ${record.tableName} SET synced = 1, sync_updated_at = ? WHERE id = ?;`,
            [syncedAt, row.id]
          );
        }
      }
    }

    const cursor = await getAppSetting(`sync_cursor_${groupId}`);
    let pullQuery = supabase
      .from('sync_records')
      .select('table_name,sync_id,payload,refs,updated_at')
      .eq('group_id', groupId)
      .order('updated_at', { ascending: true })
      .limit(5000);
    if (cursor) pullQuery = pullQuery.gte('updated_at', cursor);
    const { data: records, error: pullError } = await pullQuery;
    if (pullError) {
      if ([401, 403].includes(pullError.status)) {
        try {
          await clearSharedGroupAuthorization();
        } catch (cleanupError) {
          console.error('Unable to clear expired SHG authorization.', cleanupError);
        }
        const error = new Error(pullError.message || 'Sync pull failed.');
        error.unauthorized = true;
        throw error;
      }
      throw new Error(pullError.message || 'Sync pull failed.');
    }
    const { data: serverTime, error: timeError } = await supabase.rpc('sync_server_time');
    if (timeError) throw new Error(timeError.message || 'Unable to get the sync cursor.');

    const order = new Map(TABLES.map((table, index) => [table, index]));
    const syncRecords = records || [];
    syncRecords.sort((a, b) => (order.get(a.table_name) ?? 99) - (order.get(b.table_name) ?? 99));
    let importedCount = 0;
    if (syncRecords.length > 0) {
      const refCache = new Map();
      await setImporting(db, true);
      try {
        await db.withTransactionAsync(async () => {
          for (const record of syncRecords) {
            if (await applyRemoteRecord(db, record, groupId, {
              skipImportingToggle: true,
              access,
              refCache
            })) {
              importedCount += 1;
            }
          }
        });
      } finally {
        await setImporting(db, false);
      }
    }
    let rosterChanged = false;
    if (access.role === 'member') {
      rosterChanged = await refreshMemberNameRoster(db, groupId, selfMemberSyncId);
    }
    if (pending.length > 0 && mobileRealtimeChannel && mobileRealtimeAvailable && typeof mobileRealtimeChannel.send === 'function') {
      mobileRealtimeChannel.send({
        type: 'broadcast',
        event: 'sync_ping',
        payload: { at: Date.now() }
      }).catch(() => {});
    }
    if (serverTime) await setAppSetting(`sync_cursor_${groupId}`, serverTime);
    if (importedCount > 0 || rosterChanged) notifySyncedChanges();
    return { success: true, count: pending.length, receivedCount: importedCount };
  } catch (error) {
    console.warn('Mobile cloud sync failed.', error.message);
    return { success: false, error: error.message, unauthorized: Boolean(error.unauthorized) };
  }
}
