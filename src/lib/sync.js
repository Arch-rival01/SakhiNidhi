/**
 * Offline-first sync between Dexie and Supabase's group-scoped sync_records table.
 */
import { db, subscribeDbChanges } from './db';
import { isSupabaseConfigured, supabase } from './supabase';
import { protectMemberPayload, unprotectMemberPayload } from './financeCrypto';
import { normalizeRole } from './demoAccess';

export function isSyncConfigured() {
  return isSupabaseConfigured;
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
const GROUP_ID_KEY = 'sakhinidhi_sync_group_id';
const CURSOR_PREFIX = 'sakhinidhi_sync_cursor:';
const ROLE_STORAGE_KEY = 'sakhinidhi_authorized_role';
const FINANCIAL_KEY_STORAGE_KEY = 'sakhinidhi_financial_key';
const FINANCIAL_MEMBER_LOCAL_FIELDS = [
  'aadhaarNumber',
  'panNumber',
  'accountNumber',
  'ckycNumber',
  'bankName',
  'ifscCode',
  'photoDoc',
  'aadhaarDoc',
  'panDoc',
  'signatureDoc',
  'bankPassbookDoc'
];
let financialAccess = { role: 'member', canViewFinancials: false, financialKey: null };
const missingRelationWarnings = new Set();
let syncInFlight = null;
let syncRequested = false;
let autoSyncTimer = null;
let autoSyncUnsubscribe = null;
let localSyncTimer = null;
let autoSyncRunning = false;
let localDemoMode = false;
let realtimeChannel = null;
let realtimeConnected = false;
const handleOffline = () => {
  currentSyncState = { ...currentSyncState, isOnline: false, status: 'offline' };
  notifySyncState();
};

let syncStatusListeners = [];
let currentSyncState = {
  isConfigured: isSupabaseConfigured,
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

function getSelectedGroupId() {
  const storage = getStorage();
  const rawId = storage?.getItem(GROUP_ID_KEY) || storage?.getItem('sakhinidhi_selected_group_id');
  const groupId = Number(rawId);
  return Number.isSafeInteger(groupId) && groupId > 0 ? groupId : null;
}

function setAutoSyncInterval(intervalMs) {
  if (!autoSyncRunning) return;
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  autoSyncTimer = setInterval(() => syncNow(), intervalMs);
}

function connectRealtimeSubscription() {
  const groupId = getSelectedGroupId();
  if (localDemoMode || !autoSyncRunning || !supabase || !groupId || realtimeChannel) return;
  realtimeChannel = supabase
    .channel(`sync-records-${groupId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'sync_records',
      filter: `group_id=eq.${groupId}`
    }, () => syncNow())
    .subscribe((status, error) => {
      realtimeConnected = status === 'SUBSCRIBED';
      setAutoSyncInterval(realtimeConnected ? 30000 : 5000);
      if (error || ['CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) {
        console.warn('Supabase Realtime is unavailable.', error?.message || status);
      }
    });
}

function handleOnline() {
  syncNow();
  connectRealtimeSubscription();
}

export function setLocalDemoMode(enabled) {
  localDemoMode = Boolean(enabled);
}

function readFinancialAccessFromStorage() {
  const storage = getStorage();
  if (!storage) return financialAccess;
  const role = normalizeRole(storage.getItem(ROLE_STORAGE_KEY));
  const storedKey = storage.getItem(FINANCIAL_KEY_STORAGE_KEY) || null;
  const financialKey = role === 'member' ? null : storedKey;
  financialAccess = {
    role,
    canViewFinancials: role !== 'member' && Boolean(financialKey),
    financialKey
  };
  return financialAccess;
}

export function getFinancialAccess() {
  return readFinancialAccessFromStorage();
}

function saveFinancialAccess(role, financialKey) {
  const normalizedRole = normalizeRole(role);
  const key = normalizedRole === 'member' ? null : (financialKey || null);
  financialAccess = {
    role: normalizedRole,
    canViewFinancials: normalizedRole !== 'member' && Boolean(key),
    financialKey: key
  };
  const storage = getStorage();
  if (storage) {
    storage.setItem(ROLE_STORAGE_KEY, normalizedRole);
    if (key) storage.setItem(FINANCIAL_KEY_STORAGE_KEY, key);
    else storage.removeItem(FINANCIAL_KEY_STORAGE_KEY);
  }
  return financialAccess;
}

export async function authorizeGroup(shgCode, pin, roleOptions = {}) {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  const requestedRole = normalizeRole(roleOptions.role);
  const body = {
    shgCode: String(shgCode).trim(),
    pin: String(pin),
    role: requestedRole
  };
  if (requestedRole !== 'member') {
    body.roleId = String(roleOptions.roleId || '').trim();
    body.rolePassword = String(roleOptions.rolePassword || '');
  } else {
    body.memberName = String(roleOptions.memberName || '').trim();
    body.memberPin = String(roleOptions.memberPin || '');
  }
  const { data: result, error: joinError } = await supabase.functions.invoke('join-group', { body });
  if (joinError) {
    let message = joinError.message || 'Unable to join this SHG.';
    const response = joinError.context;
    if (response && typeof response.clone === 'function') {
      try {
        const errorBody = await response.clone().json();
        if (typeof errorBody?.error === 'string') message = errorBody.error;
      } catch {
        // Keep the generic Supabase error message.
      }
    }
    throw new Error(message);
  }
  if (!result?.email || !result?.tokenHash || !result?.group) {
    throw new Error(result?.error || 'Unable to join this SHG.');
  }
  const { error: authError } = await supabase.auth.verifyOtp({
    token_hash: result.tokenHash,
    type: 'magiclink'
  });
  if (authError) throw new Error(authError.message || 'Unable to establish SHG access.');

  const grantedRole = normalizeRole(result.role || requestedRole);
  if (grantedRole === 'member' && !result.memberSyncId) {
    throw new Error('Member sign-in was not linked to a roster record.');
  }
  const access = saveFinancialAccess(grantedRole, result.financialKey);
  const storage = getStorage();
  if (storage) {
    if (grantedRole === 'member' && result.memberSyncId) {
      storage.setItem('sakhinidhi_self_member_sync_id', String(result.memberSyncId));
    } else {
      storage.removeItem('sakhinidhi_self_member_sync_id');
    }
  }
  const group = {
    ...result.group,
    role: grantedRole,
    canViewFinancials: access.canViewFinancials,
    syncId: GROUP_SYNC_ID,
    synced: true,
    syncedAt: new Date().toISOString()
  };
  setLocalDemoMode(false);
  await db.groups.put(group);
  storage?.setItem(GROUP_ID_KEY, String(group.id));
  storage?.setItem('sakhinidhi_selected_group_id', String(group.id));
  return group;
}

export async function clearGroupAuthorization() {
  setLocalDemoMode(false);
  const storage = getStorage();
  storage?.removeItem('sakhinidhi_sync_token');
  storage?.removeItem(GROUP_ID_KEY);
  storage?.removeItem('sakhinidhi_selected_group_id');
  storage?.removeItem(ROLE_STORAGE_KEY);
  storage?.removeItem(FINANCIAL_KEY_STORAGE_KEY);
  financialAccess = { role: 'member', canViewFinancials: false, financialKey: null };
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }
}

export async function restoreAuthorizedGroup() {
  const groupId = getSelectedGroupId();
  if (!supabase || !groupId) return null;
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) return null;
  const access = readFinancialAccessFromStorage();
  const storedGroup = await db.groups.get(groupId);
  if (!storedGroup) return null;
  return {
    ...storedGroup,
    role: access.role,
    canViewFinancials: access.canViewFinancials
  };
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

function referencesUnsyncedMember(table, row, memberRows) {
  const relation = relationshipDefinitions(table);
  if (!relation.memberId) return false;
  const localMemberId = row[relation.memberId[1]];
  if (localMemberId == null || Number(localMemberId) === 0) return false;
  const member = memberRows.find((item) => Number(item.id) === Number(localMemberId));
  return !member || !member.synced || !member.syncId;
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
  let payload = tableMappers[table].toRemote(row);
  delete payload.id;
  if (table === 'members') {
    const access = readFinancialAccessFromStorage();
    payload = await protectMemberPayload(
      payload,
      access.canViewFinancials ? access.financialKey : null,
      groupId
    );
  }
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
  const access = readFinancialAccessFromStorage();
  const incomingPayload = table === 'members'
    ? await unprotectMemberPayload(
        record.payload || {},
        access.canViewFinancials ? access.financialKey : null,
        groupId
      )
    : record.payload;
  const remoteRow = { ...incomingPayload, id: existing?.id || 0 };
  for (const [field, [targetTable, localField]] of Object.entries(relationshipDefinitions(table))) {
    if (!(field in (record.refs || {}))) continue;
    const remoteKey = localField.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    if (field === 'groupId') {
      remoteRow[remoteKey] = groupId;
    } else if (!record.refs[field]) {
      remoteRow[remoteKey] = 0;
    } else {
      const related = await findLocalRef(targetTable, record.refs[field]);
      if (!related) {
        const warningKey = `${table}:${targetTable}`;
        if (!missingRelationWarnings.has(warningKey)) {
          missingRelationWarnings.add(warningKey);
          console.warn(
            `Skipping ${table} records whose ${targetTable} parent was never synced to this SHG.`
          );
        }
        return;
      }
      remoteRow[remoteKey] = related.id;
    }
  }
  if (table !== 'groups') remoteRow.group_id = groupId;

  const mapped = tableMappers[table].toLocal(remoteRow);
  const { id: _sourceId, ...withoutId } = mapped;
  if (table === 'members' && !access.canViewFinancials) {
    for (const field of FINANCIAL_MEMBER_LOCAL_FIELDS) withoutId[field] = null;
  }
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
  if (localDemoMode) {
    return { success: false, demoMode: true, reason: 'Cloud sync is disabled in local demo mode.' };
  }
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

  if (!supabase) {
    currentSyncState = { ...currentSyncState, isConfigured: false, status: 'error' };
    notifySyncState();
    return { success: false, error: 'Supabase cloud sync is not configured.' };
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  const groupId = getSelectedGroupId();
  if (sessionError || !session || !groupId) {
    currentSyncState = { ...currentSyncState, status: 'unauthorized' };
    notifySyncState();
    return {
      success: false,
      reason: sessionError?.message || 'Join the SHG before syncing.',
      unauthorized: true
    };
  }

  try {
    currentSyncState = { ...currentSyncState, isOnline: true, status: 'syncing' };
    notifySyncState();
    const rows = await getGroupRows(groupId);
    const idMaps = await assignSyncIds(rows, groupId, getDeviceId());
    const access = readFinancialAccessFromStorage();
    const pending = [];
    for (const table of SYNC_TABLES) {
      for (const row of rows[table]) {
        // Normal members cannot write member records (they carry encrypted
        // CKYC/Aadhaar/bank data). Their other tables still sync normally.
        if (table === 'members' && access.role === 'member') continue;
        // Wait for a cloud-backed member row before pushing child records that
        // reference it, otherwise the remote pull leaves dangling references
        // that break sync on every other device.
        if (access.role === 'member' && referencesUnsyncedMember(table, row, rows.members)) {
          continue;
        }
        if (!row.synced) pending.push(await makeSyncRecord(table, row, idMaps, groupId));
      }
    }

    let syncedCount = 0;
    for (const batch of splitSyncBatches(pending)) {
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
          try {
            await clearGroupAuthorization();
          } catch (cleanupError) {
            console.error('Unable to clear expired SHG authorization.', cleanupError);
          }
          currentSyncState = { ...currentSyncState, status: 'unauthorized' };
          notifySyncState();
        }
        throw new Error(pushError.message || 'Sync push failed.');
      }
      const syncedAt = pushedRows?.[0]?.updated_at || updatedAt;
      for (const record of batch) {
        const row = rows[record.tableName].find((item) => item.syncId === record.syncId);
        if (row) await db[record.tableName].update(row.id, { synced: true, syncedAt });
      }
      syncedCount += batch.length;
    }

    const cursor = getStorage()?.getItem(`${CURSOR_PREFIX}${groupId}`) || null;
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
          await clearGroupAuthorization();
        } catch (cleanupError) {
          console.error('Unable to clear expired SHG authorization.', cleanupError);
        }
        currentSyncState = { ...currentSyncState, status: 'unauthorized' };
        notifySyncState();
      }
      throw new Error(pullError.message || 'Sync pull failed.');
    }
    const { data: serverTime, error: timeError } = await supabase.rpc('sync_server_time');
    if (timeError) throw new Error(timeError.message || 'Unable to get the sync cursor.');
    const order = new Map(SYNC_ORDER.map((table, index) => [table, index]));
    const syncRecords = records || [];
    syncRecords.sort((a, b) => (order.get(a.table_name) ?? 99) - (order.get(b.table_name) ?? 99));
    for (const record of syncRecords) await applyRemoteRecord(record, groupId);

    if (serverTime) getStorage()?.setItem(`${CURSOR_PREFIX}${groupId}`, serverTime);

    currentSyncState = {
      ...currentSyncState,
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      pendingCount: 0
    };
    notifySyncState();
    return { success: true, syncedCount, receivedCount: syncRecords.length };
  } catch (err) {
    const unauthorized = currentSyncState.status === 'unauthorized';
    currentSyncState = { ...currentSyncState, status: unauthorized ? 'unauthorized' : 'error', lastError: err.message };
    notifySyncState();
    return { success: false, error: err.message, unauthorized };
  }
}

export function startAutoSync() {
  stopAutoSync();
  if (localDemoMode) return;
  autoSyncRunning = true;
  syncNow();
  setAutoSyncInterval(5000);
  connectRealtimeSubscription();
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
  if (autoSyncUnsubscribe) autoSyncUnsubscribe();
  if (localSyncTimer) clearTimeout(localSyncTimer);
  if (realtimeChannel && supabase) supabase.removeChannel(realtimeChannel);
  realtimeChannel = null;
  realtimeConnected = false;
  autoSyncTimer = null;
  autoSyncUnsubscribe = null;
  localSyncTimer = null;
  if (typeof window !== 'undefined') window.removeEventListener('online', handleOnline);
  if (typeof window !== 'undefined') window.removeEventListener('offline', handleOffline);
}
