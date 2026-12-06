/**
 * SakhiNidhi Secure Cloud Sync Engine
 * Seamless, automatic, 100% backend-driven offline-to-cloud synchronization.
 * Handles automatic bi-directional mapping between Dexie (camelCase) and Postgres (snake_case).
 * 
 * SECURITY ARCHITECTURE:
 * Supabase credentials remain server-only. Clients receive a short-lived,
 * group-scoped access token after presenting the SHG ID and shared PIN.
 */

import { db, subscribeDbChanges } from './db';

function getSyncApiEndpoint() {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_BACKEND_URL) {
    const custom = import.meta.env.VITE_BACKEND_URL.replace(/\/+$/, '');
    return `${custom}/api/sync`;
  }
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    // When running inside Android app or local origin, route directly to live Render backend
    if (
      origin.includes('localhost') ||
      origin.startsWith('capacitor://') ||
      origin.startsWith('file://') ||
      origin.startsWith('http://localhost') ||
      origin.startsWith('https://localhost')
    ) {
      return 'https://sakhinidhi-backend.onrender.com/api/sync';
    }
  }
  return 'https://sakhinidhi-backend.onrender.com/api/sync';
}

export function isSyncConfigured() {
  // Backend sync API is always configured and secured server-side
  return true;
}

// Data Mappers: Dexie (camelCase) <-> Supabase (snake_case)
const tableMappers = {
  groups: {
    toRemote: (row) => ({
      id: Number(row.id),
      name: row.name || 'सखी मंडल',
      village: row.village || 'झारखंड',
      meeting_day: row.meetingDay || 'Thursday',
      weekly_saving: Number(row.weeklySaving) || 100,
      interest_rate: Number(row.interestRate) || 2,
      late_fine: Number(row.lateFine) || 10,
      max_loan_multiple: Number(row.maxLoanMultiple) || 3,
      created_at: row.createdAt || new Date().toISOString(),
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      name: row.name,
      village: row.village,
      meetingDay: row.meeting_day || 'Thursday',
      weeklySaving: Number(row.weekly_saving) || 100,
      interestRate: Number(row.interest_rate) || 2,
      lateFine: Number(row.late_fine) || 10,
      maxLoanMultiple: Number(row.max_loan_multiple) || 3,
      createdAt: row.created_at || new Date().toISOString(),
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  },
  members: {
    toRemote: (row) => ({
      id: Number(row.id),
      group_id: Number(row.groupId),
      name: row.name,
      phone: row.phone || null,
      role: row.role || 'member',
      avatar_color: row.avatarColor || '#165A3E',
      active: row.active !== false,
      joined_date: row.joinedDate || new Date().toISOString(),
      guardian_name: row.guardianName || null,
      dob: row.dob || null,
      gender: row.gender || null,
      address: row.address || null,
      village: row.village || null,
      aadhaar_number: row.aadhaarNumber || null,
      pan_number: row.panNumber || null,
      has_no_pan: row.hasNoPan != null ? Boolean(row.hasNoPan) : null,
      bank_name: row.bankName || null,
      account_number: row.accountNumber || null,
      ifsc_code: row.ifscCode || null,
      photo_doc: row.photoDoc || null,
      aadhaar_doc: row.aadhaarDoc || null,
      pan_doc: row.panDoc || null,
      signature_doc: row.signatureDoc || null,
      bank_passbook_doc: row.bankPassbookDoc || null,
      ckyc_number: row.ckycNumber || null,
      ckyc_status: row.ckycStatus || null,
      is_sachiv_verified: row.isSachivVerified != null ? Boolean(row.isSachivVerified) : null,
      verified_by: row.verifiedBy || null,
      verified_at: row.verifiedAt || null,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => {
      const mapped = {
        id: Number(row.id),
        groupId: Number(row.group_id),
        name: row.name,
        synced: true,
        syncedAt: row.synced_at || new Date().toISOString()
      };
      if (row.phone !== undefined && row.phone !== null) mapped.phone = row.phone;
      if (row.role !== undefined && row.role !== null) mapped.role = row.role;
      if (row.avatar_color !== undefined && row.avatar_color !== null) mapped.avatarColor = row.avatar_color;
      if (row.active !== undefined && row.active !== null) {
        mapped.active = typeof row.active === 'boolean' ? row.active : Number(row.active) !== 0;
      }
      if (row.joined_date !== undefined && row.joined_date !== null) mapped.joinedDate = row.joined_date;
      if (row.guardian_name !== undefined && row.guardian_name !== null) mapped.guardianName = row.guardian_name;
      if (row.dob !== undefined && row.dob !== null) mapped.dob = row.dob;
      if (row.gender !== undefined && row.gender !== null) mapped.gender = row.gender;
      if (row.address !== undefined && row.address !== null) mapped.address = row.address;
      if (row.village !== undefined && row.village !== null) mapped.village = row.village;
      if (row.aadhaar_number !== undefined && row.aadhaar_number !== null) mapped.aadhaarNumber = row.aadhaar_number;
      if (row.pan_number !== undefined && row.pan_number !== null) mapped.panNumber = row.pan_number;
      if (row.has_no_pan !== undefined && row.has_no_pan !== null) mapped.hasNoPan = Boolean(row.has_no_pan);
      if (row.bank_name !== undefined && row.bank_name !== null) mapped.bankName = row.bank_name;
      if (row.account_number !== undefined && row.account_number !== null) mapped.accountNumber = row.account_number;
      if (row.ifsc_code !== undefined && row.ifsc_code !== null) mapped.ifscCode = row.ifsc_code;
      if (row.photo_doc !== undefined && row.photo_doc !== null) mapped.photoDoc = row.photo_doc;
      if (row.aadhaar_doc !== undefined && row.aadhaar_doc !== null) mapped.aadhaarDoc = row.aadhaar_doc;
      if (row.pan_doc !== undefined && row.pan_doc !== null) mapped.panDoc = row.pan_doc;
      if (row.signature_doc !== undefined && row.signature_doc !== null) mapped.signatureDoc = row.signature_doc;
      if (row.bank_passbook_doc !== undefined && row.bank_passbook_doc !== null) mapped.bankPassbookDoc = row.bank_passbook_doc;
      if (row.ckyc_number !== undefined && row.ckyc_number !== null) mapped.ckycNumber = row.ckyc_number;
      if (row.ckyc_status !== undefined && row.ckyc_status !== null) mapped.ckycStatus = row.ckyc_status;
      if (row.is_sachiv_verified !== undefined && row.is_sachiv_verified !== null) mapped.isSachivVerified = Boolean(row.is_sachiv_verified);
      if (row.verified_by !== undefined && row.verified_by !== null) mapped.verifiedBy = row.verified_by;
      if (row.verified_at !== undefined && row.verified_at !== null) mapped.verifiedAt = row.verified_at;
      return mapped;
    }
  },
  meetings: {
    toRemote: (row) => ({
      id: Number(row.id),
      group_id: Number(row.groupId),
      meeting_number: Number(row.meetingNumber) || 1,
      meeting_date: row.meetingDate,
      is_locked: Boolean(row.isLocked || row.locked),
      locked_at: row.lockedAt || null,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      groupId: Number(row.group_id),
      meetingNumber: Number(row.meeting_number) || 1,
      meetingDate: row.meeting_date,
      isLocked: Boolean(row.is_locked),
      locked: Boolean(row.is_locked),
      lockedAt: row.locked_at || null,
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  },
  attendance: {
    toRemote: (row) => ({
      id: Number(row.id),
      meeting_id: Number(row.meetingId),
      member_id: Number(row.memberId),
      status: row.status || 'present',
      date: row.date,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      meetingId: Number(row.meeting_id),
      memberId: Number(row.member_id),
      status: row.status || 'present',
      date: row.date,
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  },
  savings: {
    toRemote: (row) => ({
      id: Number(row.id),
      meeting_id: Number(row.meetingId),
      member_id: Number(row.memberId),
      amount: Number(row.amount) || 0,
      date: row.date,
      reversed: Boolean(row.reversed),
      reversal_reason: row.reversalReason || null,
      reversed_at: row.reversedAt || null,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      ...(row.group_id != null ? { groupId: Number(row.group_id) } : {}),
      meetingId: Number(row.meeting_id),
      memberId: Number(row.member_id),
      amount: Number(row.amount) || 0,
      date: row.date,
      reversed: Boolean(row.reversed),
      reversalReason: row.reversal_reason || null,
      reversedAt: row.reversed_at || null,
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  },
  loans: {
    toRemote: (row) => ({
      id: Number(row.id),
      group_id: Number(row.groupId),
      member_id: Number(row.memberId),
      principal: Number(row.principal) || 0,
      purpose: row.purpose || '',
      interest_rate: Number(row.interestRate) || 2,
      tenure_months: Number(row.tenureMonths) || 4,
      status: row.status || 'active',
      disbursed_date: row.disbursedDate || row.issuedDate || new Date().toISOString().split('T')[0],
      due_date: row.dueDate || null,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => {
      const loanDate = row.disbursed_date || row.issued_date || null;
      return {
        id: Number(row.id),
        groupId: Number(row.group_id),
        memberId: Number(row.member_id),
        principal: Number(row.principal) || 0,
        purpose: row.purpose || '',
        interestRate: Number(row.interest_rate) || 2,
        tenureMonths: Number(row.tenure_months) || 4,
        status: row.status || 'active',
        disbursedDate: loanDate,
        issuedDate: loanDate,
        dueDate: row.due_date || null,
        synced: true,
        syncedAt: row.synced_at || new Date().toISOString()
      };
    }
  },
  repayments: {
    toRemote: (row) => ({
      id: Number(row.id),
      loan_id: Number(row.loanId),
      member_id: Number(row.memberId),
      meeting_id: Number(row.meetingId),
      amount: Number(row.amount) || 0,
      principal_paid: Number(row.principalPaid) || 0,
      interest_paid: Number(row.interestPaid) || 0,
      fine_paid: Number(row.finePaid) || 0,
      date: row.date,
      reversed: Boolean(row.reversed),
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      ...(row.group_id != null ? { groupId: Number(row.group_id) } : {}),
      loanId: Number(row.loan_id),
      memberId: Number(row.member_id),
      meetingId: Number(row.meeting_id),
      amount: Number(row.amount) || 0,
      principalPaid: Number(row.principal_paid) || 0,
      interestPaid: Number(row.interest_paid) || 0,
      finePaid: Number(row.fine_paid) || 0,
      date: row.date,
      reversed: Boolean(row.reversed),
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  },
  audit_log: {
    toRemote: (row) => ({
      id: Number(row.id),
      group_id: Number(row.groupId || 1),
      action: row.action,
      entity: row.entity,
      entity_id: Number(row.entityId) || null,
      details: typeof row.details === 'object' ? JSON.stringify(row.details) : String(row.details || ''),
      actor: row.actor || 'Treasurer',
      timestamp: row.timestamp || new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      groupId: Number(row.group_id),
      action: row.action,
      entity: row.entity,
      entityId: Number(row.entity_id) || null,
      details: row.details,
      actor: row.actor || 'Treasurer',
      timestamp: row.timestamp || new Date().toISOString()
    })
  },
  fines: {
    toRemote: (row) => ({
      id: Number(row.id),
      group_id: Number(row.groupId),
      meeting_id: Number(row.meetingId),
      member_id: Number(row.memberId),
      amount: Number(row.amount) || 0,
      reason: row.reason || '',
      date: row.date,
      synced_at: new Date().toISOString()
    }),
    toLocal: (row) => ({
      id: Number(row.id),
      groupId: Number(row.group_id),
      meetingId: Number(row.meeting_id),
      memberId: Number(row.member_id),
      amount: Number(row.amount) || 0,
      reason: row.reason || '',
      date: row.date,
      synced: true,
      syncedAt: row.synced_at || new Date().toISOString()
    })
  }
};

const SYNC_TABLES = ['groups', 'members', 'meetings', 'loans', 'attendance', 'savings', 'repayments', 'fines', 'audit_log'];
const SYNC_ORDER = ['groups', 'members', 'meetings', 'loans', 'attendance', 'savings', 'repayments', 'fines', 'audit_log'];
const GROUP_SYNC_ID = 'group:123456';
const AUTH_TOKEN_KEY = 'sakhinidhi_sync_token';
const GROUP_ID_KEY = 'sakhinidhi_sync_group_id';
const CURSOR_PREFIX = 'sakhinidhi_sync_cursor:';
let syncInFlight = null;
let syncRequested = false;
let autoSyncTimer = null;
let autoSyncUnsubscribe = null;
let localSyncTimer = null;
let autoSyncRunning = false;
let realtimeSocket = null;
let realtimeReconnectTimer = null;
let realtimeRetryDelay = 1000;
let realtimeConnected = false;
const handleOffline = () => {
  currentSyncState = { ...currentSyncState, isOnline: false, status: 'offline' };
  notifySyncState();
};

let syncStatusListeners = [];
let currentSyncState = {
  isConfigured: true,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'synced',
  lastSyncedAt: null,
  pendingCount: 0
};

export function subscribeSyncStatus(callback) {
  syncStatusListeners.push(callback);
  callback(currentSyncState);
  return () => {
    syncStatusListeners = syncStatusListeners.filter(cb => cb !== callback);
  };
}

function notifySyncState() {
  syncStatusListeners.forEach(cb => {
    try { cb(currentSyncState); } catch (e) { console.error(e); }
  });
}

function getStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getDeviceId() {
  const storage = getStorage();
  if (!storage) return `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let deviceId = storage.getItem('sakhinidhi_sync_device_id');
  if (!deviceId) {
    deviceId = globalThis.crypto?.randomUUID?.() || `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    storage.setItem('sakhinidhi_sync_device_id', deviceId);
  }
  return deviceId;
}

function getAuthToken() {
  return getStorage()?.getItem(AUTH_TOKEN_KEY) || null;
}

function getSelectedGroupId() {
  const storage = getStorage();
  const rawId = storage?.getItem(GROUP_ID_KEY) || storage?.getItem('sakhinidhi_selected_group_id');
  const groupId = Number(rawId);
  return Number.isSafeInteger(groupId) && groupId > 0 ? groupId : null;
}

function groupApiBase() {
  return getSyncApiEndpoint().replace(/\/api\/sync\/?$/, '');
}

function setAutoSyncInterval(intervalMs) {
  if (!autoSyncRunning) return;
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  autoSyncTimer = setInterval(() => syncNow(), intervalMs);
}

function scheduleRealtimeReconnect() {
  if (!autoSyncRunning || realtimeReconnectTimer) return;
  realtimeReconnectTimer = setTimeout(() => {
    realtimeReconnectTimer = null;
    connectRealtimeSocket();
  }, realtimeRetryDelay);
  realtimeRetryDelay = Math.min(realtimeRetryDelay * 2, 30000);
}

function connectRealtimeSocket() {
  if (!autoSyncRunning || typeof window === 'undefined' || typeof window.WebSocket !== 'function') return;
  if (
    realtimeSocket &&
    [window.WebSocket.CONNECTING, window.WebSocket.OPEN].includes(realtimeSocket.readyState)
  ) return;
  const token = getAuthToken();
  if (!token) return;

  try {
    const url = new URL(`${groupApiBase()}/api/sync/realtime`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new window.WebSocket(url.toString());
    realtimeSocket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token }));
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'authenticated') {
        realtimeConnected = Boolean(message.realtime);
        realtimeRetryDelay = 1000;
        setAutoSyncInterval(realtimeConnected ? 30000 : 5000);
        syncNow();
      } else if (message.type === 'realtime_status') {
        realtimeConnected = Boolean(message.available);
        setAutoSyncInterval(realtimeConnected ? 30000 : 5000);
      } else if (message.type === 'sync_records_changed') {
        syncNow();
      }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (realtimeSocket === socket) realtimeSocket = null;
      realtimeConnected = false;
      setAutoSyncInterval(5000);
      scheduleRealtimeReconnect();
    };
  } catch (error) {
    console.warn('Unable to connect to SHG Realtime.', error);
    scheduleRealtimeReconnect();
  }
}

function handleOnline() {
  syncNow();
  connectRealtimeSocket();
}

export async function authorizeGroup(shgCode, pin) {
  const response = await fetch(`${groupApiBase()}/api/groups/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shgCode: String(shgCode).trim(), pin: String(pin) })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.token || !result.group) {
    throw new Error(result.error || 'Unable to join this SHG.');
  }

  const group = {
    ...result.group,
    syncId: GROUP_SYNC_ID,
    synced: true,
    syncedAt: new Date().toISOString()
  };
  await db.groups.put(group);
  const storage = getStorage();
  storage?.setItem(AUTH_TOKEN_KEY, result.token);
  storage?.setItem(GROUP_ID_KEY, String(group.id));
  storage?.setItem('sakhinidhi_selected_group_id', String(group.id));
  return group;
}

export function clearGroupAuthorization() {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem(AUTH_TOKEN_KEY);
  storage.removeItem(GROUP_ID_KEY);
  storage.removeItem('sakhinidhi_selected_group_id');
}

export async function restoreAuthorizedGroup() {
  const groupId = getSelectedGroupId();
  if (!getAuthToken() || !groupId) return null;
  return (await db.groups.get(groupId)) || null;
}

function relationshipDefinitions(table) {
  return {
    members: { groupId: ['groups', 'groupId'] },
    meetings: { groupId: ['groups', 'groupId'] },
    attendance: { meetingId: ['meetings', 'meetingId'], memberId: ['members', 'memberId'] },
    savings: { groupId: ['groups', 'groupId'], meetingId: ['meetings', 'meetingId'], memberId: ['members', 'memberId'] },
    loans: { groupId: ['groups', 'groupId'], memberId: ['members', 'memberId'] },
    repayments: { groupId: ['groups', 'groupId'], loanId: ['loans', 'loanId'], memberId: ['members', 'memberId'], meetingId: ['meetings', 'meetingId'] },
    fines: { groupId: ['groups', 'groupId'], meetingId: ['meetings', 'meetingId'], memberId: ['members', 'memberId'] },
    audit_log: { groupId: ['groups', 'groupId'] }
  }[table] || {};
}

async function getGroupRows(groupId) {
  const rows = {};
  for (const table of SYNC_TABLES) rows[table] = await db[table].toArray();

  const groupIds = new Set(rows.groups.filter((row) => Number(row.id) === groupId).map((row) => Number(row.id)));
  rows.groups = rows.groups.filter((row) => groupIds.has(Number(row.id)));
  const memberIds = new Set(rows.members.filter((row) => groupIds.has(Number(row.groupId))).map((row) => Number(row.id)));
  const meetingIds = new Set(rows.meetings.filter((row) => groupIds.has(Number(row.groupId))).map((row) => Number(row.id)));
  const loanIds = new Set(rows.loans.filter((row) => groupIds.has(Number(row.groupId))).map((row) => Number(row.id)));

  rows.members = rows.members.filter((row) => groupIds.has(Number(row.groupId)));
  rows.meetings = rows.meetings.filter((row) => groupIds.has(Number(row.groupId)));
  rows.loans = rows.loans.filter((row) => groupIds.has(Number(row.groupId)));
  rows.attendance = rows.attendance.filter((row) => meetingIds.has(Number(row.meetingId)) || memberIds.has(Number(row.memberId)));
  rows.savings = rows.savings.filter((row) => meetingIds.has(Number(row.meetingId)) || memberIds.has(Number(row.memberId)));
  rows.repayments = rows.repayments.filter((row) => loanIds.has(Number(row.loanId)) || memberIds.has(Number(row.memberId)));
  rows.fines = rows.fines.filter((row) => meetingIds.has(Number(row.meetingId)) || memberIds.has(Number(row.memberId)));
  rows.audit_log = rows.audit_log.filter((row) => groupIds.has(Number(row.groupId)));
  return rows;
}

async function assignSyncIds(rows, groupId, deviceId) {
  const idMaps = {};
  for (const table of SYNC_TABLES) {
    idMaps[table] = new Map();
    for (const row of rows[table]) {
      let syncId = row.syncId;
      if (table === 'groups') {
        syncId = GROUP_SYNC_ID;
      } else if (!syncId) {
        syncId = row.synced
          ? `legacy:${table}:${row.id}`
          : `${deviceId}:${table}:${row.id}`;
        await db[table].update(row.id, { syncId });
      }
      idMaps[table].set(String(row.id), syncId);
      row.syncId = syncId;
    }
  }
  idMaps.groups.set(String(groupId), GROUP_SYNC_ID);
  return idMaps;
}

async function makeSyncRecord(table, row, idMaps, groupId) {
  const payload = tableMappers[table].toRemote(row);
  delete payload.id;
  const refs = {};
  for (const [field, [targetTable, localField]] of Object.entries(relationshipDefinitions(table))) {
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
  if (table !== 'groups') payload.group_id = groupId;
  return { tableName: table, syncId: row.syncId, payload, refs };
}

async function findLocalRef(table, syncId) {
  if (!syncId) return null;
  return db[table].where('syncId').equals(syncId).first();
}

async function applyRemoteRecord(record, groupId) {
  const table = record.table_name;
  if (!tableMappers[table] || !db[table]) return;

  const existing = await findLocalRef(table, record.sync_id);
  if (
    existing?.syncUpdatedAt &&
    record.updated_at &&
    existing.syncUpdatedAt >= record.updated_at
  ) return;
  if (existing && existing.synced === false) return;
  const remoteRow = { ...record.payload, id: existing?.id || 0 };
  for (const [field, [targetTable, localField]] of Object.entries(relationshipDefinitions(table))) {
    if (!(field in (record.refs || {}))) continue;
    const remoteKey = localField.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    if (field === 'groupId') {
      remoteRow[remoteKey] = groupId;
    } else if (!record.refs[field]) {
      remoteRow[remoteKey] = 0;
    } else {
      const related = await findLocalRef(targetTable, record.refs[field]);
      if (!related) throw new Error(`Missing ${targetTable} parent for remote ${table} record.`);
      remoteRow[remoteKey] = related.id;
    }
  }
  if (table !== 'groups') remoteRow.group_id = groupId;

  const mapped = tableMappers[table].toLocal(remoteRow);
  const { id: _sourceId, ...withoutId } = mapped;
  const next = {
    ...(existing || {}),
    ...withoutId,
    ...(existing ? { id: existing.id } : {}),
    syncId: record.sync_id,
    syncUpdatedAt: record.updated_at,
    synced: true,
    syncedAt: record.updated_at
  };
  if (existing) await db[table].put(next);
  else await db[table].add(next);
}

function authHeaders(token) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

function splitSyncBatches(records) {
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

export async function syncNow() {
  if (syncInFlight) {
    syncRequested = true;
    return syncInFlight;
  }
  syncInFlight = performSync();
  try {
    return await syncInFlight;
  } finally {
    const shouldRetry = syncRequested && autoSyncRunning;
    syncRequested = false;
    syncInFlight = null;
    if (shouldRetry) queueMicrotask(() => syncNow());
  }
}

async function performSync() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    currentSyncState = { ...currentSyncState, isOnline: false, status: 'offline' };
    notifySyncState();
    return { success: false, reason: 'Device is offline' };
  }

  const token = getAuthToken();
  const groupId = getSelectedGroupId();
  if (!token || !groupId) {
    currentSyncState = { ...currentSyncState, status: 'unauthorized' };
    notifySyncState();
    return { success: false, reason: 'Join the SHG before syncing.' };
  }

  try {
    currentSyncState = { ...currentSyncState, isOnline: true, status: 'syncing' };
    notifySyncState();
    const rows = await getGroupRows(groupId);
    const idMaps = await assignSyncIds(rows, groupId, getDeviceId());
    const pending = [];
    for (const table of SYNC_TABLES) {
      for (const row of rows[table]) {
        if (!row.synced) pending.push(await makeSyncRecord(table, row, idMaps, groupId));
      }
    }

    let syncedCount = 0;
    for (const batch of splitSyncBatches(pending)) {
      const response = await fetch(getSyncApiEndpoint(), {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ action: 'push', records: batch })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) {
          clearGroupAuthorization();
          currentSyncState = { ...currentSyncState, status: 'unauthorized' };
          notifySyncState();
        }
        throw new Error(result.error || `Sync push failed (${response.status}).`);
      }
      for (const record of batch) {
        const row = rows[record.tableName].find((item) => item.syncId === record.syncId);
        if (row) await db[record.tableName].update(row.id, { synced: true, syncedAt: result.serverTime });
      }
      syncedCount += batch.length;
    }

    const cursor = getStorage()?.getItem(`${CURSOR_PREFIX}${groupId}`) || null;
    const response = await fetch(getSyncApiEndpoint(), {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ action: 'pull', since: cursor })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result.records)) {
      if (response.status === 401) {
        clearGroupAuthorization();
        currentSyncState = { ...currentSyncState, status: 'unauthorized' };
        notifySyncState();
      }
      throw new Error(result.error || `Sync pull failed (${response.status}).`);
    }
    const order = new Map(SYNC_ORDER.map((table, index) => [table, index]));
    result.records.sort((a, b) => (order.get(a.table_name) ?? 99) - (order.get(b.table_name) ?? 99));
    for (const record of result.records) await applyRemoteRecord(record, groupId);

    if (result.serverTime) getStorage()?.setItem(`${CURSOR_PREFIX}${groupId}`, result.serverTime);

    currentSyncState = {
      ...currentSyncState,
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      pendingCount: 0
    };
    notifySyncState();
    return { success: true, syncedCount, receivedCount: result.records.length };
  } catch (err) {
    const unauthorized = currentSyncState.status === 'unauthorized';
    currentSyncState = { ...currentSyncState, status: unauthorized ? 'unauthorized' : 'error', lastError: err.message };
    notifySyncState();
    return { success: false, error: err.message, unauthorized };
  }
}

export function startAutoSync() {
  stopAutoSync();
  autoSyncRunning = true;
  syncNow();
  setAutoSyncInterval(5000);
  connectRealtimeSocket();
  autoSyncUnsubscribe = subscribeDbChanges(() => {
    if (localSyncTimer) clearTimeout(localSyncTimer);
    localSyncTimer = setTimeout(() => syncNow(), 500);
  });
  if (typeof window !== 'undefined') window.addEventListener('online', handleOnline);
  if (typeof window !== 'undefined') window.addEventListener('offline', handleOffline);
}

export function stopAutoSync() {
  autoSyncRunning = false;
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  if (realtimeReconnectTimer) clearTimeout(realtimeReconnectTimer);
  if (autoSyncUnsubscribe) autoSyncUnsubscribe();
  if (localSyncTimer) clearTimeout(localSyncTimer);
  realtimeSocket?.close(1000, 'Sync stopped.');
  realtimeSocket = null;
  realtimeReconnectTimer = null;
  realtimeConnected = false;
  autoSyncTimer = null;
  autoSyncUnsubscribe = null;
  localSyncTimer = null;
  if (typeof window !== 'undefined') window.removeEventListener('online', handleOnline);
  if (typeof window !== 'undefined') window.removeEventListener('offline', handleOffline);
}
