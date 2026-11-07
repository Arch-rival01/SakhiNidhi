/**
 * SakhiNidhi Secure Mobile Sync Client
 * 
 * SECURITY:
 * Absolutely ZERO Supabase keys, JWTs, or database credentials exist inside this app.
 * All requests communicate strictly with our secure backend (/api/sync).
 */

import { getDatabase } from './db';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://sakhinidhi-backend.onrender.com';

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

    // 2. Transmit safely to backend endpoint
    const payload = {
      action: 'push',
      records: {
        meetings: unsyncedMeetings,
        savings: unsyncedSavings,
        loans: unsyncedLoans,
        repayments: unsyncedRepayments,
        members: unsyncedMembers
      }
    };

    const response = await fetch(`${BACKEND_URL}/api/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Platform': 'react-native'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Sync failed with HTTP ${response.status}`);
    }

    // 3. Mark all successfully transmitted records as synced in SQLite
    await db.execAsync(`
      UPDATE meetings SET synced = 1 WHERE synced = 0;
      UPDATE savings SET synced = 1 WHERE synced = 0;
      UPDATE loans SET synced = 1 WHERE synced = 0;
      UPDATE repayments SET synced = 1 WHERE synced = 0;
      UPDATE members SET synced = 1 WHERE synced = 0;
    `);

    return { success: true, count: totalUnsynced };
  } catch (error) {
    console.warn('Mobile cloud sync deferred (offline safe):', error.message);
    return { success: false, error: error.message };
  }
}

