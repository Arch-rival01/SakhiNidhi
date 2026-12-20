import * as SQLite from 'expo-sqlite';
import {
  calculateFundBalance,
  calculateLoanEligibility,
  calculateAccruedInterestDue,
  splitRepayment,
  addMonthsToDate
} from './finance';

let dbInstance = null;
let dbInitPromise = null;
let settingsWriteChain = Promise.resolve();
const localMutationListeners = new Set();

export function subscribeLocalDbMutations(listener) {
  if (typeof listener !== 'function') return () => {};
  localMutationListeners.add(listener);
  return () => {
    localMutationListeners.delete(listener);
  };
}

function notifyLocalDbMutation(table) {
  for (const listener of localMutationListeners) {
    try {
      listener(table);
    } catch (err) {
      console.warn('Local DB mutation listener error:', err);
    }
  }
}

// The founding demo members only belong to the offline local-demo build. In a
// cloud-authenticated build the roster arrives from Supabase, so seeding it
// locally would upload duplicate people on every fresh install.
const LOCAL_DEMO_SEED = (typeof __DEV__ !== 'undefined' && __DEV__)
  || process.env.EXPO_PUBLIC_LOCAL_DEMO_MODE === 'true';

export async function getDatabase() {
  if (dbInstance) {
    return dbInstance;
  }
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      const opened = await SQLite.openDatabaseAsync('sakhinidhi.db');
      await initSchema(opened);
      dbInstance = opened;
      return opened;
    })().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

async function ensureColumn(db, tableName, columnName, columnDef) {
  try {
    const columns = await db.getAllAsync(`PRAGMA table_info(${tableName});`);
    const exists = Array.isArray(columns) && columns.some(
      (col) => String(col.name || '').toLowerCase() === columnName.toLowerCase()
    );
    if (!exists) {
      await db.execAsync(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
    }
  } catch {
    // Graceful no-op on environments where schema already has the column
  }
}

async function initSchema(db) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_code TEXT,
      name TEXT NOT NULL,
      village TEXT NOT NULL,
      meeting_day TEXT DEFAULT 'Thursday',
      weekly_saving INTEGER DEFAULT 100,
      interest_rate REAL DEFAULT 2.0,
      late_fine INTEGER DEFAULT 10,
      max_loan_multiple INTEGER DEFAULT 3,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER,
      name TEXT NOT NULL,
      guardian_name TEXT,
      phone TEXT,
      role TEXT DEFAULT 'member',
      avatar_color TEXT DEFAULT '#165A3E',
      aadhaar_number TEXT,
      pan_number TEXT,
      has_no_pan INTEGER DEFAULT 0,
      bank_name TEXT,
      account_number TEXT,
      ifsc_code TEXT,
      ckyc_number TEXT,
      ckyc_status TEXT DEFAULT 'pending',
      photo_doc TEXT,
      aadhaar_doc TEXT,
      pan_doc TEXT,
      signature_doc TEXT,
      bank_passbook_doc TEXT,
      is_sachiv_verified INTEGER DEFAULT 0,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER,
      meeting_number INTEGER,
      date TEXT NOT NULL,
      total_attendance INTEGER DEFAULT 0,
      total_savings INTEGER DEFAULT 0,
      total_repayments INTEGER DEFAULT 0,
      status TEXT DEFAULT 'locked',
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER,
      member_id INTEGER,
      status TEXT DEFAULT 'present',
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS savings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER,
      member_id INTEGER,
      amount INTEGER NOT NULL,
      date TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER,
      member_id INTEGER,
      principal INTEGER NOT NULL,
      interest_rate REAL DEFAULT 2.0,
      tenure_months INTEGER DEFAULT 4,
      disbursed_date TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS repayments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER,
      member_id INTEGER,
      meeting_id INTEGER,
      amount INTEGER NOT NULL,
      principal_paid INTEGER NOT NULL,
      interest_paid INTEGER NOT NULL,
      date TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS fines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER,
      meeting_id INTEGER,
      member_id INTEGER,
      amount INTEGER NOT NULL,
      reason TEXT,
      date TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER,
      action TEXT NOT NULL,
      table_name TEXT,
      record_id INTEGER,
      details TEXT,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // Migrate away any legacy plaintext pin column if present on existing devices
  try {
    const columns = await db.getAllAsync('PRAGMA table_info(groups);');
    if (Array.isArray(columns) && columns.some((col) => col.name === 'pin')) {
      await db.execAsync('UPDATE groups SET pin = NULL;');
      await db.execAsync('ALTER TABLE groups DROP COLUMN pin;');
    }
  } catch {
    // Older SQLite / mock environments without ALTER TABLE DROP COLUMN support
  }

  // Idempotent additive migrations for CKYC and Loan fields
  await ensureColumn(db, 'groups', 'group_code', 'TEXT');
  await ensureColumn(db, 'members', 'dob', 'TEXT');
  await ensureColumn(db, 'members', 'address', 'TEXT');
  await ensureColumn(db, 'members', 'village', 'TEXT');
  await ensureColumn(db, 'members', 'verified_by', 'TEXT');
  await ensureColumn(db, 'members', 'verified_at', 'TEXT');
  await ensureColumn(db, 'members', 'gender', 'TEXT');
  await ensureColumn(db, 'members', 'active', 'INTEGER DEFAULT 1');
  await ensureColumn(db, 'members', 'joined_date', 'TEXT');
  await ensureColumn(db, 'meetings', 'locked_at', 'TEXT');
  await ensureColumn(db, 'attendance', 'date', 'TEXT');
  await ensureColumn(db, 'savings', 'group_id', 'INTEGER');
  await ensureColumn(db, 'savings', 'reversed', 'INTEGER DEFAULT 0');
  await ensureColumn(db, 'savings', 'reversal_reason', 'TEXT');
  await ensureColumn(db, 'savings', 'reversed_at', 'TEXT');
  await ensureColumn(db, 'repayments', 'fine_paid', 'INTEGER DEFAULT 0');
  await ensureColumn(db, 'repayments', 'reversed', 'INTEGER DEFAULT 0');
  await ensureColumn(db, 'repayments', 'group_id', 'INTEGER');
  await ensureColumn(db, 'audit_log', 'actor', 'TEXT');
  await ensureColumn(db, 'loans', 'purpose', 'TEXT');
  await ensureColumn(db, 'loans', 'due_date', 'TEXT');

  const syncTables = ['groups', 'members', 'meetings', 'attendance', 'savings', 'loans', 'repayments', 'fines', 'audit_log'];
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS sync_control (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      importing INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO sync_control (id, importing) VALUES (1, 0);
  `);
  for (const tableName of syncTables) {
    await ensureColumn(db, tableName, 'sync_id', 'TEXT');
    await ensureColumn(db, tableName, 'sync_updated_at', 'TEXT');
    await db.execAsync(`
      CREATE UNIQUE INDEX IF NOT EXISTS ${tableName}_sync_id_unique
      ON ${tableName} (sync_id) WHERE sync_id IS NOT NULL;
      CREATE TRIGGER IF NOT EXISTS ${tableName}_sync_dirty_update
      AFTER UPDATE ON ${tableName}
      WHEN (SELECT importing FROM sync_control WHERE id = 1) = 0
        AND NEW.synced = OLD.synced
      BEGIN
        UPDATE ${tableName} SET synced = 0 WHERE id = NEW.id;
      END;
    `);
  }

  // Seed default group if empty
  const groupCount = await db.getFirstAsync('SELECT COUNT(*) as count FROM groups;');
  if (groupCount.count === 0) {
    await db.runAsync(`
      INSERT INTO groups (name, village, meeting_day, weekly_saving, interest_rate)
      VALUES ('सखी मंडल, जमशेदपुर', 'सुंदरनगर, पूर्वी सिंहभूम', 'Thursday', 100, 2.0);
    `);

    // Seed 10 founding SHG tribal members
    const membersList = LOCAL_DEMO_SEED ? [
      ['सीता सोरेन', 'लीडर (अध्यक्ष)', '#165A3E', '9876543210'],
      ['पार्वती मुर्मू', 'सचिव', '#E8892B', '9876543211'],
      ['सुनीता हांसदा', 'कोषाध्यक्ष', '#2563EB', '9876543212'],
      ['बहामुनी बास्के', 'सदस्य', '#7C3AED', '9876543213'],
      ['मालोती टुडू', 'सदस्य', '#059669', '9876543214'],
      ['सुमित्रा किस्कू', 'सदस्य', '#DB2777', '9876543215'],
      ['अंजली हेंब्रम', 'सदस्य', '#EA580C', '9876543216'],
      ['मीना मरांडी', 'सदस्य', '#0891B2', '9876543217'],
      ['आरती बेसरा', 'सदस्य', '#4F46E5', '9876543218'],
      ['रीता चौड़े', 'सदस्य', '#65A30D', '9876543219']
    ] : [];

    for (const [name, role, color, phone] of membersList) {
      await db.runAsync(`
        INSERT INTO members (group_id, name, role, avatar_color, phone, ckyc_status)
        VALUES (1, ?, ?, ?, ?, 'verified');
      `, [name, role, color, phone]);
    }

    // Seed initial active loan only in the offline demo build.
    if (LOCAL_DEMO_SEED) {
      await db.runAsync(`
        INSERT INTO loans (group_id, member_id, principal, interest_rate, tenure_months, disbursed_date, status)
        VALUES (1, 3, 5000, 2.0, 4, date('now', '-30 days'), 'active');
      `);
    }
  }
}

export async function getAppSetting(key) {
  if (!key) return null;
  const db = await getDatabase();
  const row = await db.getFirstAsync('SELECT value FROM app_settings WHERE key = ?;', [String(key)]);
  return row?.value ?? null;
}

export async function setAppSetting(key, value) {
  if (!key) {
    throw new Error('Setting key is required');
  }
  const k = String(key);
  const strVal = value === null || value === undefined ? null : String(value);

  const runWrite = async () => {
    const db = await getDatabase();
    if (strVal === null) {
      await db.runAsync('DELETE FROM app_settings WHERE key = ?;', [k]);
      return strVal;
    }
    const existing = await db.getFirstAsync('SELECT key FROM app_settings WHERE key = ?;', [k]);
    if (existing) {
      await db.runAsync('UPDATE app_settings SET value = ? WHERE key = ?;', [strVal, k]);
    } else {
      await db.runAsync('INSERT INTO app_settings (key, value) VALUES (?, ?);', [k, strVal]);
    }
    return strVal;
  };

  const next = settingsWriteChain.then(runWrite, runWrite);
  settingsWriteChain = next.catch(() => {});
  return next;
}

export async function getMembers(groupId = 1, { includeInactive = false } = {}) {
  const db = await getDatabase();
  const activeClause = includeInactive ? '' : ' AND active = 1';
  if (groupId !== null && groupId !== undefined) {
    return await db.getAllAsync(
      `SELECT * FROM members WHERE group_id = ?${activeClause} ORDER BY id ASC;`,
      [Number(groupId)]
    );
  }
  return await db.getAllAsync(`SELECT * FROM members WHERE 1 = 1${activeClause} ORDER BY id ASC;`);
}

export function isMemberStrictlyVerified(member) {
  if (!member || typeof member !== 'object') return false;
  const aadhaarDoc = member.aadhaar_doc ?? member.aadhaarDoc;
  const hasNoPan = Boolean(member.has_no_pan ?? member.hasNoPan);
  const panDoc = member.pan_doc ?? member.panDoc;
  const photoDoc = member.photo_doc ?? member.photoDoc;
  const signatureDoc = member.signature_doc ?? member.signatureDoc;
  const isSachivFlag = Boolean(
    member.is_sachiv_verified === 1 ||
    member.is_sachiv_verified === true ||
    member.isSachivVerified === true ||
    member.isSachivVerified === 1
  );
  const verifiedBy = member.verified_by ?? member.verifiedBy;
  const ckycStatus = member.ckyc_status ?? member.ckycStatus;

  return Boolean(
    aadhaarDoc &&
    (hasNoPan || panDoc) &&
    photoDoc &&
    signatureDoc &&
    isSachivFlag &&
    verifiedBy &&
    ckycStatus === 'verified'
  );
}

const AVATAR_PALETTE = [
  '#165A3E', '#E8892B', '#2563EB', '#7C3AED', '#059669',
  '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#65A30D'
];

function computeVerificationFields(data, existing = null) {
  const pick = (snake, camel) => {
    if (data && data[snake] !== undefined) return data[snake];
    if (data && camel && data[camel] !== undefined) return data[camel];
    return existing?.[snake] ?? null;
  };

  const aadhaarDoc = pick('aadhaar_doc', 'aadhaarDoc');
  const hasNoPanVal = data?.has_no_pan !== undefined ? data.has_no_pan : data?.hasNoPan;
  const hasNoPan = hasNoPanVal !== undefined ? (hasNoPanVal ? 1 : 0) : (existing?.has_no_pan ? 1 : 0);
  const panDoc = pick('pan_doc', 'panDoc');
  const photoDoc = pick('photo_doc', 'photoDoc');
  const signatureDoc = pick('signature_doc', 'signatureDoc');
  const sachivVal = data?.is_sachiv_verified !== undefined ? data.is_sachiv_verified : data?.isSachivVerified;
  const isSachivVerified = sachivVal !== undefined ? (sachivVal ? 1 : 0) : (existing?.is_sachiv_verified ? 1 : 0);

  const resolvedVerifiedBy =
    data?.verified_by !== undefined
      ? data.verified_by
      : data?.verifiedBy !== undefined
        ? data.verifiedBy
        : (existing?.verified_by || 'सचिव (Sachiv)');
  const resolvedVerifiedAt =
    data?.verified_at !== undefined
      ? data.verified_at
      : data?.verifiedAt !== undefined
        ? data.verifiedAt
        : (existing?.verified_at || new Date().toISOString());

  const hasAllDocs = Boolean(aadhaarDoc && (hasNoPan === 1 || panDoc) && photoDoc && signatureDoc);
  const isFullyVerified = Boolean(isSachivVerified === 1 && hasAllDocs && resolvedVerifiedBy);

  return {
    ckyc_status: isFullyVerified ? 'verified' : 'pending',
    verified_by: isFullyVerified ? resolvedVerifiedBy : null,
    verified_at: isFullyVerified ? resolvedVerifiedAt : null,
    has_no_pan: hasNoPan,
    is_sachiv_verified: isSachivVerified,
    aadhaar_doc: aadhaarDoc,
    pan_doc: panDoc,
    photo_doc: photoDoc,
    signature_doc: signatureDoc
  };
}

export async function addMember(memberData) {
  const name = String(memberData?.name ?? '').trim();
  if (!name) {
    throw new Error('Member name is required');
  }

  const db = await getDatabase();
  const groupId = Number(memberData.group_id ?? memberData.groupId ?? 1) || 1;
  const guardianName = memberData.guardian_name ?? memberData.guardianName ?? null;
  const phone = memberData.phone ? String(memberData.phone).trim() : null;
  const role = memberData.role || 'सदस्य';
  const existingCountRow = await db.getFirstAsync('SELECT COUNT(*) as count FROM members WHERE group_id = ?;', [groupId]);
  const avatarColor =
    memberData.avatar_color ??
    memberData.avatarColor ??
    AVATAR_PALETTE[(existingCountRow?.count || 0) % AVATAR_PALETTE.length];
  const dob = memberData.dob ?? null;
  const address = memberData.address ?? null;
  const village = memberData.village ?? null;
  const aadhaarNumber = memberData.aadhaar_number ?? memberData.aadhaarNumber ?? null;
  const panNumber = memberData.pan_number ?? memberData.panNumber ?? null;
  const bankName = memberData.bank_name ?? memberData.bankName ?? null;
  const accountNumber = memberData.account_number ?? memberData.accountNumber ?? null;
  const ifscCode = memberData.ifsc_code ?? memberData.ifscCode ?? null;
  const ckycNumber = memberData.ckyc_number ?? memberData.ckycNumber ?? null;
  const bankPassbookDoc = memberData.bank_passbook_doc ?? memberData.bankPassbookDoc ?? null;

  const ver = computeVerificationFields(memberData, null);
  const nowIso = new Date().toISOString();

  let insertedId = null;
  await db.withTransactionAsync(async () => {
    const res = await db.runAsync(
      `INSERT INTO members (
        group_id, name, guardian_name, phone, role, avatar_color,
        dob, address, village,
        aadhaar_number, pan_number, has_no_pan,
        bank_name, account_number, ifsc_code, ckyc_number, ckyc_status,
        photo_doc, aadhaar_doc, pan_doc, signature_doc, bank_passbook_doc,
        is_sachiv_verified, verified_by, verified_at, synced
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0);`,
      [
        groupId, name, guardianName, phone, role, avatarColor,
        dob, address, village,
        aadhaarNumber, panNumber, ver.has_no_pan,
        bankName, accountNumber, ifscCode, ckycNumber, ver.ckyc_status,
        ver.photo_doc, ver.aadhaar_doc, ver.pan_doc, ver.signature_doc, bankPassbookDoc,
        ver.is_sachiv_verified, ver.verified_by, ver.verified_at
      ]
    );
    insertedId = res.lastInsertRowId;

    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'ADD_MEMBER', 'members', ?, ?, ?, 0);`,
      [groupId, insertedId, JSON.stringify({ name, role, ckyc_status: ver.ckyc_status }), nowIso]
    );
  });

  const rows = await db.getAllAsync('SELECT * FROM members WHERE id = ?;', [insertedId]);
  notifyLocalDbMutation('members');
  return rows[0] || null;
}

export async function updateMemberCkyc(memberId, ckycData = {}) {
  const id = Number(memberId);
  if (!id) {
    throw new Error('Valid memberId is required');
  }
  const db = await getDatabase();
  const existingRows = await db.getAllAsync('SELECT * FROM members WHERE id = ?;', [id]);
  const existing = existingRows[0];
  if (!existing) {
    throw new Error(`Member ${id} not found`);
  }

  const pick = (snake, camel) => {
    if (ckycData[snake] !== undefined) return ckycData[snake];
    if (camel && ckycData[camel] !== undefined) return ckycData[camel];
    return existing[snake] ?? null;
  };

  const name = String(pick('name', 'name') || existing.name).trim();
  const guardianName = pick('guardian_name', 'guardianName');
  const phone = pick('phone', 'phone');
  const role = pick('role', 'role') || existing.role || 'सदस्य';
  const dob = pick('dob', 'dob');
  const address = pick('address', 'address');
  const village = pick('village', 'village');
  const aadhaarNumber = pick('aadhaar_number', 'aadhaarNumber');
  const panNumber = pick('pan_number', 'panNumber');
  const bankName = pick('bank_name', 'bankName');
  const accountNumber = pick('account_number', 'accountNumber');
  const ifscCode = pick('ifsc_code', 'ifscCode');
  const ckycNumber = pick('ckyc_number', 'ckycNumber');
  const bankPassbookDoc = pick('bank_passbook_doc', 'bankPassbookDoc');

  const ver = computeVerificationFields(ckycData, existing);
  const nowIso = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE members SET
        name = ?, guardian_name = ?, phone = ?, role = ?,
        dob = ?, address = ?, village = ?,
        aadhaar_number = ?, pan_number = ?, has_no_pan = ?,
        bank_name = ?, account_number = ?, ifsc_code = ?, ckyc_number = ?, ckyc_status = ?,
        photo_doc = ?, aadhaar_doc = ?, pan_doc = ?, signature_doc = ?, bank_passbook_doc = ?,
        is_sachiv_verified = ?, verified_by = ?, verified_at = ?, synced = 0
      WHERE id = ?;`,
      [
        name, guardianName, phone, role,
        dob, address, village,
        aadhaarNumber, panNumber, ver.has_no_pan,
        bankName, accountNumber, ifscCode, ckycNumber, ver.ckyc_status,
        ver.photo_doc, ver.aadhaar_doc, ver.pan_doc, ver.signature_doc, bankPassbookDoc,
        ver.is_sachiv_verified, ver.verified_by, ver.verified_at, id
      ]
    );

    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'UPDATE_MEMBER_CKYC', 'members', ?, ?, ?, 0);`,
      [existing.group_id || 1, id, JSON.stringify({ name, ckyc_status: ver.ckyc_status }), nowIso]
    );
  });

  const updatedRows = await db.getAllAsync('SELECT * FROM members WHERE id = ?;', [id]);
  notifyLocalDbMutation('members');
  return updatedRows[0] || null;
}

/**
 * Soft-removes a member from the active roster. The row is kept (and synced)
 * with active = 0 so historical attendance, savings, and loan records still
 * resolve their member reference. Only the President may call this from the UI.
 */
export async function removeMember(memberId) {
  const id = Number(memberId);
  if (!id) {
    throw new Error('Valid memberId is required');
  }
  const db = await getDatabase();
  const existingRows = await db.getAllAsync('SELECT * FROM members WHERE id = ?;', [id]);
  const existing = existingRows[0];
  if (!existing) {
    throw new Error(`Member ${id} not found`);
  }

  const nowIso = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE members SET active = 0, synced = 0 WHERE id = ?;',
      [id]
    );
    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'REMOVE_MEMBER', 'members', ?, ?, ?, 0);`,
      [existing.group_id || 1, id, JSON.stringify({ name: existing.name }), nowIso]
    );
  });

  notifyLocalDbMutation('members');
  return { ...existing, active: 0 };
}

export async function getLoansWithRemaining(groupId = 1) {
  const db = await getDatabase();
  const loans = groupId !== null && groupId !== undefined
    ? await db.getAllAsync('SELECT * FROM loans WHERE group_id = ? ORDER BY id DESC;', [Number(groupId)])
    : await db.getAllAsync('SELECT * FROM loans ORDER BY id DESC;');

  const members = groupId !== null && groupId !== undefined
    ? await db.getAllAsync('SELECT * FROM members WHERE group_id = ?;', [Number(groupId)])
    : await db.getAllAsync('SELECT * FROM members;');

  const repayments = await db.getAllAsync('SELECT * FROM repayments;');

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const repaymentMap = new Map();
  for (const r of repayments) {
    const list = repaymentMap.get(r.loan_id) || [];
    list.push(r);
    repaymentMap.set(r.loan_id, list);
  }

  return loans.map((loan) => {
    const borrower = memberMap.get(loan.member_id) || {};
    const loanReps = repaymentMap.get(loan.id) || [];
    const principalPaid = loanReps.reduce((sum, r) => sum + (Number(r.principal_paid) || 0), 0);
    const interestPaid = loanReps.reduce((sum, r) => sum + (Number(r.interest_paid) || 0), 0);
    const totalRepaid = loanReps.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const remainingPrincipal = Math.max(0, (Number(loan.principal) || 0) - principalPaid);

    return {
      ...loan,
      borrower_name: borrower.name || 'सदस्य',
      avatar_color: borrower.avatar_color || '#165A3E',
      borrower_phone: borrower.phone || null,
      principal_paid: principalPaid,
      interest_paid: interestPaid,
      total_repaid: totalRepaid,
      remaining_principal: remainingPrincipal
    };
  });
}

export async function getGroupSummary(groupId = 1) {
  const gId = Number(groupId) || 1;
  const db = await getDatabase();

  const groupRows = await db.getAllAsync('SELECT * FROM groups WHERE id = ?;', [gId]);
  const group = groupRows[0] || null;
  const members = await db.getAllAsync(
    'SELECT * FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1 ORDER BY id ASC;',
    [gId]
  );
  const loans = await db.getAllAsync('SELECT * FROM loans WHERE group_id = ?;', [gId]);
  const allSavings = await db.getAllAsync('SELECT * FROM savings;');
  const allRepayments = await db.getAllAsync('SELECT * FROM repayments;');
  const meetings = await db.getAllAsync('SELECT * FROM meetings WHERE group_id = ?;', [gId]);

  const memberIdSet = new Set(members.map((m) => m.id));
  const loanIdSet = new Set(loans.map((l) => l.id));

  const groupSavings = allSavings.filter((s) => memberIdSet.has(s.member_id));
  const groupRepayments = allRepayments.filter(
    (r) => loanIdSet.has(r.loan_id) || memberIdSet.has(r.member_id)
  );

  const savingsTotal = groupSavings.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const repaymentsTotal = groupRepayments.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const principalRepaidTotal = groupRepayments.reduce((sum, r) => sum + (Number(r.principal_paid) || 0), 0);
  const interestCollectedTotal = groupRepayments.reduce((sum, r) => sum + (Number(r.interest_paid) || 0), 0);

  const nonCancelledLoans = loans.filter((l) => l.status !== 'cancelled');
  const loansDisbursedTotal = nonCancelledLoans.reduce((sum, l) => sum + (Number(l.principal) || 0), 0);
  const loansOutstanding = Math.max(0, loansDisbursedTotal - principalRepaidTotal);
  const fundBalance = calculateFundBalance(savingsTotal, repaymentsTotal, loansDisbursedTotal);
  const activeLoanCount = loans.filter((l) => l.status === 'active' || l.status === 'overdue').length;

  return {
    groupId: gId,
    group,
    memberCount: members.length,
    meetingCount: meetings.length,
    activeLoanCount,
    savingsTotal,
    repaymentsTotal,
    principalRepaidTotal,
    interestCollectedTotal,
    loansDisbursedTotal,
    loansOutstanding,
    fundBalance
  };
}

function computeDueDate(disbursedDate, tenureMonths) {
  return addMonthsToDate(disbursedDate, tenureMonths) || addMonthsToDate(new Date(), tenureMonths);
}

export async function disburseLoan(loanData) {
  const groupId = Number(loanData?.group_id ?? loanData?.groupId ?? 1) || 1;
  const memberId = Number(loanData?.member_id ?? loanData?.memberId);
  const principal = Number(loanData?.principal);
  const tenureMonths = Math.max(1, Math.round(Number(loanData?.tenure_months ?? loanData?.tenureMonths ?? 4) || 4));
  const purpose = loanData?.purpose ? String(loanData.purpose) : 'other';
  const disbursedDate = loanData?.disbursed_date ?? loanData?.disbursedDate ?? new Date().toISOString().slice(0, 10);
  const dueDate = loanData?.due_date ?? loanData?.dueDate ?? computeDueDate(disbursedDate, tenureMonths);

  if (!memberId) {
    throw new Error('Borrower member_id is required');
  }
  if (!Number.isSafeInteger(principal) || principal <= 0) {
    throw new Error('Loan principal must be a whole-rupee amount greater than 0');
  }

  const db = await getDatabase();
  const memberRows = await db.getAllAsync('SELECT * FROM members WHERE id = ? AND group_id = ?;', [memberId, groupId]);
  const member = memberRows[0];
  if (!member) {
    throw new Error(`Member ${memberId} not found in group ${groupId}`);
  }

  const summary = await getGroupSummary(groupId);
  const parsedInterestRate = Number(loanData?.interest_rate ?? loanData?.interestRate ?? summary.group?.interest_rate ?? 2.0);
  if (!Number.isFinite(parsedInterestRate) || parsedInterestRate < 0) {
    throw new Error('Monthly interest rate must be a non-negative number');
  }
  const interestRate = parsedInterestRate;
  const nowIso = new Date().toISOString();

  let insertedId = null;
  await db.withTransactionAsync(async () => {
    const currentSummary = await getGroupSummary(groupId);
    const memberLoans = await db.getAllAsync(
      'SELECT * FROM loans WHERE member_id = ? AND group_id = ?;',
      [memberId, groupId]
    );
    if (memberLoans.some((loan) => loan.status === 'overdue')) {
      throw new Error('Member is ineligible: has an overdue loan');
    }

    const memberSavingsRows = await db.getAllAsync(
      'SELECT amount FROM savings WHERE member_id = ?;',
      [memberId]
    );
    const memberSavings = memberSavingsRows.reduce((sum, saving) => sum + (Number(saving.amount) || 0), 0);
    const maxMultipleValue = Number(currentSummary.group?.max_loan_multiple);
    const maxMultiple = Number.isFinite(maxMultipleValue) ? maxMultipleValue : 3;
    const maxEligible = calculateLoanEligibility(memberSavings, maxMultiple);
    if (memberSavings <= 0 || principal > maxEligible) {
      throw new Error(`Loan exceeds member eligibility limit (max: ₹${maxEligible})`);
    }
    if (principal > currentSummary.fundBalance) {
      throw new Error(`Insufficient group fund balance (available: ₹${currentSummary.fundBalance}, requested: ₹${principal})`);
    }

    const res = await db.runAsync(
      `INSERT INTO loans (
        group_id, member_id, principal, interest_rate, tenure_months,
        disbursed_date, status, purpose, due_date, synced
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, 0);`,
      [groupId, memberId, principal, interestRate, tenureMonths, disbursedDate, purpose, dueDate]
    );
    insertedId = res.lastInsertRowId;

    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'DISBURSE_LOAN', 'loans', ?, ?, ?, 0);`,
      [groupId, insertedId, JSON.stringify({ memberId, principal, tenureMonths, purpose }), nowIso]
    );
  });

  const rows = await db.getAllAsync('SELECT * FROM loans WHERE id = ?;', [insertedId]);
  notifyLocalDbMutation('loans');
  return rows[0] || null;
}

export async function recordLoanRepayment(loanId, amount, options = {}) {
  const id = Number(loanId);
  const payAmount = Number(amount);
  if (!id) {
    throw new Error('Valid loanId is required');
  }
  if (!Number.isSafeInteger(payAmount) || payAmount <= 0) {
    throw new Error('Repayment amount must be a whole-rupee amount greater than 0');
  }

  const db = await getDatabase();
  const dateStr = options.date || new Date().toISOString().slice(0, 10);
  const meetingId = Number(options.meetingId ?? options.meeting_id ?? 0) || 0;
  const nowIso = new Date().toISOString();

  let result = null;
  await db.withTransactionAsync(async () => {
    const loanRows = await db.getAllAsync('SELECT * FROM loans WHERE id = ?;', [id]);
    const loan = loanRows[0];
    if (!loan) {
      throw new Error(`Loan ${id} not found`);
    }
    if (loan.status === 'closed' || loan.status === 'paid' || loan.status === 'cancelled') {
      throw new Error(`Loan ${id} is already ${loan.status}`);
    }

    const existingReps = await db.getAllAsync('SELECT * FROM repayments WHERE loan_id = ?;', [id]);
    const alreadyPrincipalPaid = existingReps.reduce((sum, r) => sum + (Number(r.principal_paid) || 0), 0);
    const currentRemaining = Math.max(0, (Number(loan.principal) || 0) - alreadyPrincipalPaid);

    const interestDue = calculateAccruedInterestDue(loan, existingReps, dateStr);
    const split = splitRepayment(payAmount, currentRemaining, loan.interest_rate ?? 2, interestDue);

    const repRes = await db.runAsync(
      `INSERT INTO repayments (loan_id, member_id, meeting_id, amount, principal_paid, interest_paid, date, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0);`,
      [id, loan.member_id, meetingId, payAmount, split.principalPaid, split.interestPaid, dateStr]
    );

    const nextStatus = split.remainingPrincipal <= 0 ? 'closed' : loan.status;
    if (split.remainingPrincipal <= 0) {
      await db.runAsync('UPDATE loans SET status = ?, synced = 0 WHERE id = ?;', ['closed', id]);
    }

    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'LOAN_REPAYMENT', 'repayments', ?, ?, ?, 0);`,
      [loan.group_id || 1, repRes.lastInsertRowId, JSON.stringify({ loanId: id, amount: payAmount, ...split }), nowIso]
    );

    result = {
      repaymentId: repRes.lastInsertRowId,
      loanId: id,
      memberId: loan.member_id,
      amount: payAmount,
      ...split,
      loanStatus: nextStatus
    };
  });

  notifyLocalDbMutation('repayments');
  return result;
}

export async function lockMeetingAtomic({
  groupId = 1,
  date,
  attendanceMap = {},
  savingsMap = {},
  repaymentsMap = {}
} = {}) {
  const gId = Number(groupId) || 1;
  const meetingDate = date || new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  const db = await getDatabase();

  let lockResult = null;
  await db.withTransactionAsync(async () => {
    const groupMembers = await db.getAllAsync('SELECT id FROM members WHERE group_id = ?;', [gId]);
    const groupMemberIds = new Set(groupMembers.map((m) => Number(m.id)));

    const attendanceEntries = Object.entries(attendanceMap);
    for (const [mIdRaw] of attendanceEntries) {
      const mId = Number(mIdRaw);
      if (!mId || !groupMemberIds.has(mId)) {
        throw new Error(`Member ${mIdRaw} does not belong to group ${gId}`);
      }
    }

    for (const [mIdRaw, rawAmt] of Object.entries(savingsMap)) {
      const amt = Number(rawAmt) || 0;
      if (amt > 0) {
        const mId = Number(mIdRaw);
        if (!mId || !groupMemberIds.has(mId)) {
          throw new Error(`Member ${mIdRaw} in savingsMap does not belong to group ${gId}`);
        }
      }
    }

    const maxRow = await db.getFirstAsync(
      'SELECT COALESCE(MAX(meeting_number), 0) as max_num FROM meetings WHERE group_id = ?;',
      [gId]
    );
    const meetingNumber = (Number(maxRow?.max_num) || 0) + 1;

    const presentMemberIds = attendanceEntries
      .filter(([, status]) => status === true || status === 'present')
      .map(([mId]) => Number(mId));

    const totalAttendance = presentMemberIds.length;

    let totalSavings = 0;
    const presentSavingsEntries = [];
    for (const mId of presentMemberIds) {
      const rawAmt = savingsMap[mId] ?? savingsMap[String(mId)] ?? 0;
      const amt = Math.max(0, Number(rawAmt) || 0);
      totalSavings += amt;
      if (amt > 0) {
        presentSavingsEntries.push([mId, amt]);
      }
    }

    const repaymentEntries = Object.entries(repaymentsMap)
      .map(([lId, amt]) => [Number(lId), Math.max(0, Number(amt) || 0)])
      .filter(([lId, amt]) => lId > 0 && amt > 0);
    const totalRepayments = repaymentEntries.reduce((sum, [, amt]) => sum + amt, 0);

    const mRes = await db.runAsync(
      `INSERT INTO meetings (group_id, meeting_number, date, total_attendance, total_savings, total_repayments, status, synced)
       VALUES (?, ?, ?, ?, ?, ?, 'locked', 0);`,
      [gId, meetingNumber, meetingDate, totalAttendance, totalSavings, totalRepayments]
    );
    const meetingId = mRes.lastInsertRowId;

    for (const [mIdRaw, statusVal] of attendanceEntries) {
      const statusStr = (statusVal === true || statusVal === 'present') ? 'present' : 'absent';
      await db.runAsync(
        'INSERT INTO attendance (meeting_id, member_id, status, synced) VALUES (?, ?, ?, 0);',
        [meetingId, Number(mIdRaw), statusStr]
      );
    }

    for (const [mId, amt] of presentSavingsEntries) {
      await db.runAsync(
        'INSERT INTO savings (meeting_id, member_id, amount, date, synced) VALUES (?, ?, ?, ?, 0);',
        [meetingId, mId, amt, meetingDate]
      );
    }

    for (const [loanId, amount] of repaymentEntries) {
      const loanRows = await db.getAllAsync('SELECT * FROM loans WHERE id = ?;', [loanId]);
      const loan = loanRows[0];
      if (!loan) {
        throw new Error(`Loan ${loanId} not found during meeting lock`);
      }
      if (Number(loan.group_id) !== gId) {
        throw new Error(`Loan ${loanId} does not belong to group ${gId}`);
      }
      if (loan.status === 'closed' || loan.status === 'paid' || loan.status === 'cancelled') {
        throw new Error(`Loan ${loanId} is already ${loan.status}`);
      }

      const existingReps = await db.getAllAsync('SELECT * FROM repayments WHERE loan_id = ?;', [loanId]);
      const alreadyPrincipalPaid = existingReps.reduce((sum, r) => sum + (Number(r.principal_paid) || 0), 0);
      const currentRemaining = Math.max(0, (Number(loan.principal) || 0) - alreadyPrincipalPaid);
      const interestDue = calculateAccruedInterestDue(loan, existingReps, meetingDate);
      const split = splitRepayment(amount, currentRemaining, loan.interest_rate ?? 2, interestDue);

      await db.runAsync(
        `INSERT INTO repayments (loan_id, member_id, meeting_id, amount, principal_paid, interest_paid, date, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0);`,
        [loanId, loan.member_id, meetingId, amount, split.principalPaid, split.interestPaid, meetingDate]
      );

      if (split.remainingPrincipal <= 0) {
        await db.runAsync('UPDATE loans SET status = ?, synced = 0 WHERE id = ?;', ['closed', loanId]);
      }
    }

    await db.runAsync(
      `INSERT INTO audit_log (group_id, action, table_name, record_id, details, timestamp, synced)
       VALUES (?, 'LOCK_MEETING', 'meetings', ?, ?, ?, 0);`,
      [gId, meetingId, JSON.stringify({ meetingNumber, totalAttendance, totalSavings, totalRepayments }), nowIso]
    );

    lockResult = {
      meetingId,
      meetingNumber,
      date: meetingDate,
      totalAttendance,
      totalSavings,
      totalRepayments
    };
  });

  notifyLocalDbMutation('meetings');
  return lockResult;
}
