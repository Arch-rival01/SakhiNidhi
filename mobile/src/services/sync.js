import { getDatabase } from './db';
import { getSecret } from './secureStorage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://sakhinidhi-backend.onrender.com';

function normalizeMemberForSync(member) {
  return {
    ...member,
    dob: member.dob ?? null,
    address: member.address ?? null,
    village: member.village ?? null,
    aadhaar_number: member.aadhaar_number ?? null,
    pan_number: member.pan_number ?? null,
    has_no_pan: member.has_no_pan ? 1 : 0,
    bank_name: member.bank_name ?? null,
    account_number: member.account_number ?? null,
    ifsc_code: member.ifsc_code ?? null,
    ckyc_number: member.ckyc_number ?? null,
    ckyc_status: member.ckyc_status || 'pending',
    photo_doc: member.photo_doc ?? null,
    aadhaar_doc: member.aadhaar_doc ?? null,
    pan_doc: member.pan_doc ?? null,
    signature_doc: member.signature_doc ?? null,
    bank_passbook_doc: member.bank_passbook_doc ?? null,
    is_sachiv_verified: member.is_sachiv_verified ? 1 : 0,
    verified_by: member.verified_by ?? null,
    verified_at: member.verified_at ?? null
  };
}

function normalizeLoanForSync(loan) {
  return {
    ...loan,
    purpose: loan.purpose ?? 'other',
    due_date: loan.due_date ?? null
  };
}

export async function getPendingSyncCount() {
  const db = await getDatabase();
  const [m, s, l, r, mem] = await Promise.all([
    db.getFirstAsync('SELECT COUNT(*) as count FROM meetings WHERE synced = 0;'),
    db.getFirstAsync('SELECT COUNT(*) as count FROM savings WHERE synced = 0;'),
    db.getFirstAsync('SELECT COUNT(*) as count FROM loans WHERE synced = 0;'),
    db.getFirstAsync('SELECT COUNT(*) as count FROM repayments WHERE synced = 0;'),
    db.getFirstAsync('SELECT COUNT(*) as count FROM members WHERE synced = 0;')
  ]);
  return (
    (m?.count || 0) +
    (s?.count || 0) +
    (l?.count || 0) +
    (r?.count || 0) +
    (mem?.count || 0)
  );
}

export async function syncMobileWithCloud() {
  const db = await getDatabase();

  try {
    // 1. Gather all unsynced local records
    const [unsyncedMeetings, unsyncedSavings, unsyncedLoans, unsyncedRepayments, unsyncedMembers] = await Promise.all([
      db.getAllAsync('SELECT * FROM meetings WHERE synced = 0;'),
      db.getAllAsync('SELECT * FROM savings WHERE synced = 0;'),
      db.getAllAsync('SELECT * FROM loans WHERE synced = 0;'),
      db.getAllAsync('SELECT * FROM repayments WHERE synced = 0;'),
      db.getAllAsync('SELECT * FROM members WHERE synced = 0;')
    ]);

    const totalUnsynced =
      unsyncedMeetings.length +
      unsyncedSavings.length +
      unsyncedLoans.length +
      unsyncedRepayments.length +
      unsyncedMembers.length;

    if (totalUnsynced === 0) {
      return { success: true, message: 'सब कुछ पहले से सिंक है (Already synced)' };
    }

    // Gate: Check for auth token in hardware keystore
    const authToken = await getSecret('auth_token');
    if (!authToken) {
      return { success: false, error: 'Unauthorized: Missing authentication token' };
    }

    // Capture exact transmitted record IDs to prevent in-flight race condition
    const meetingIds = unsyncedMeetings.map(r => r.id);
    const savingIds = unsyncedSavings.map(r => r.id);
    const loanIds = unsyncedLoans.map(r => r.id);
    const repaymentIds = unsyncedRepayments.map(r => r.id);
    const memberIds = unsyncedMembers.map(r => r.id);

    // 2. Transmit safely to backend endpoint with Bearer authorization
    const payload = {
      action: 'push',
      records: {
        meetings: unsyncedMeetings,
        savings: unsyncedSavings,
        loans: unsyncedLoans.map(normalizeLoanForSync),
        repayments: unsyncedRepayments,
        members: unsyncedMembers.map(normalizeMemberForSync)
      }
    };

    const response = await fetch(`${BACKEND_URL}/api/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Platform': 'react-native',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Sync failed with HTTP ${response.status}`);
    }

    // 3. Mark ONLY transmitted IDs as synced
    const updatePromises = [];
    if (meetingIds.length > 0) {
      updatePromises.push(db.runAsync(`UPDATE meetings SET synced = 1 WHERE id IN (${meetingIds.join(',')});`));
    }
    if (savingIds.length > 0) {
      updatePromises.push(db.runAsync(`UPDATE savings SET synced = 1 WHERE id IN (${savingIds.join(',')});`));
    }
    if (loanIds.length > 0) {
      updatePromises.push(db.runAsync(`UPDATE loans SET synced = 1 WHERE id IN (${loanIds.join(',')});`));
    }
    if (repaymentIds.length > 0) {
      updatePromises.push(db.runAsync(`UPDATE repayments SET synced = 1 WHERE id IN (${repaymentIds.join(',')});`));
    }
    if (memberIds.length > 0) {
      updatePromises.push(db.runAsync(`UPDATE members SET synced = 1 WHERE id IN (${memberIds.join(',')});`));
    }
    await Promise.all(updatePromises);

    return { success: true, count: totalUnsynced };
  } catch (error) {
    console.warn('Mobile cloud sync deferred (offline safe):', error.message);
    return { success: false, error: error.message };
  }
}
