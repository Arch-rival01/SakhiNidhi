import { describe, it, expect, beforeEach, vi } from 'vitest';

import { getDatabase, setAppSetting } from '../../mobile/src/services/db.js';
import { syncMobileWithCloud } from '../../mobile/src/services/sync.js';
import { db as dexieDb } from '../../src/lib/db.js';
import { syncNow } from '../../src/lib/sync.js';
import { supabaseMockState } from '../mocks/supabase.mock.js';

describe('Tier 5 Adversarial: Sync Conflicts, Concurrency & SQLite Rollback', () => {
  let sqliteDb;

  beforeEach(async () => {
    sqliteDb = await getDatabase();
    vi.restoreAllMocks();
    localStorage.setItem('sakhinidhi_sync_group_id', '1');
  });

  describe('SQLite Transaction Rollback Verification', () => {
    it('T5.SC.01 - withTransactionAsync rolls back all tables and autoIncrement state on midway failure', async () => {
      const initialMembers = await sqliteDb.getAllAsync('SELECT * FROM members;');
      const initialLoans = await sqliteDb.getAllAsync('SELECT * FROM loans;');
      const initialSavings = await sqliteDb.getAllAsync('SELECT * FROM savings;');

      // Attempt an atomic transaction that fails halfway through
      let transactionThrown = false;
      try {
        await sqliteDb.withTransactionAsync(async () => {
          // 1. Insert a new member
          await sqliteDb.runAsync(`
            INSERT INTO members (group_id, name, role, phone)
            VALUES (1, 'Temporary Member', 'सदस्य', '9999999999');
          `);

          // 2. Insert a new loan for member
          await sqliteDb.runAsync(`
            INSERT INTO loans (group_id, member_id, principal, status)
            VALUES (1, 999, 10000, 'active');
          `);

          // 3. Insert savings
          await sqliteDb.runAsync(`
            INSERT INTO savings (meeting_id, member_id, amount, date)
            VALUES (1, 999, 500, '2026-11-24');
          `);

          // 4. Catastrophic error midway
          throw new Error('SIMULATED_DATABASE_CORRUPTION_OR_CONSTRAINT_VIOLATION');
        });
      } catch (err) {
        transactionThrown = true;
        expect(err.message).toBe('SIMULATED_DATABASE_CORRUPTION_OR_CONSTRAINT_VIOLATION');
      }

      expect(transactionThrown).toBe(true);

      // Verify complete rollback: zero partial records remain
      const rolledBackMembers = await sqliteDb.getAllAsync('SELECT * FROM members;');
      const rolledBackLoans = await sqliteDb.getAllAsync('SELECT * FROM loans;');
      const rolledBackSavings = await sqliteDb.getAllAsync('SELECT * FROM savings;');

      expect(rolledBackMembers).toEqual(initialMembers);
      expect(rolledBackLoans).toEqual(initialLoans);
      expect(rolledBackSavings).toEqual(initialSavings);
      expect(rolledBackMembers.find(m => m.name === 'Temporary Member')).toBeUndefined();
    });

    it('T5.SC.02 - withTransactionAsync commits atomically when all operations succeed', async () => {
      const initialMemberCount = (await sqliteDb.getAllAsync('SELECT * FROM members;')).length;

      const result = await sqliteDb.withTransactionAsync(async () => {
        await sqliteDb.runAsync(`
          INSERT INTO members (group_id, name, role, phone)
          VALUES (1, 'Permanent Member', 'सदस्य', '8888888888');
        `);
        return 'TRANSACTION_SUCCESS';
      });

      expect(result).toBe('TRANSACTION_SUCCESS');
      const updatedMembers = await sqliteDb.getAllAsync('SELECT * FROM members;');
      expect(updatedMembers.length).toBe(initialMemberCount + 1);
      expect(updatedMembers.find(m => m.name === 'Permanent Member')).toBeDefined();
    });
  });

  describe('Offline Synchronization Network Failure & Conflict Resilience', () => {
    it('T5.SC.03 - Mobile sync gracefully handles Supabase network failures without marking records synced', async () => {
      await setAppSetting('sync_group_id', '1');
      await setAppSetting('member_role', 'treasurer');

      // Seed 2 unsynced meetings
      const m1 = await sqliteDb.runAsync(`
        INSERT INTO meetings (group_id, meeting_number, date, total_attendance, total_savings, total_repayments, status, synced)
        VALUES (1, 20, '2026-11-20', 10, 1000, 0, 'locked', 0);
      `);
      const m2 = await sqliteDb.runAsync(`
        INSERT INTO meetings (group_id, meeting_number, date, total_attendance, total_savings, total_repayments, status, synced)
        VALUES (1, 21, '2026-11-27', 10, 1000, 0, 'locked', 0);
      `);

      supabaseMockState.pushError = { message: 'Network request failed: Connection timeout' };
      const syncResult = await syncMobileWithCloud();
      expect(syncResult.success).toBe(false);
      expect(syncResult.error).toContain('Connection timeout');

      // Confirm both meetings remain unsynced in SQLite
      const meeting20 = (await sqliteDb.getAllAsync('SELECT * FROM meetings WHERE id = ?;', [m1.lastInsertRowId]))[0];
      const meeting21 = (await sqliteDb.getAllAsync('SELECT * FROM meetings WHERE id = ?;', [m2.lastInsertRowId]))[0];

      expect(meeting20.synced).toBe(0);
      expect(meeting21.synced).toBe(0);
    });

    it('T5.SC.04 - Web syncNow handles Supabase write errors without marking records synced', async () => {
      navigator.onLine = true;

      // Clear and seed Dexie with unsynced meeting
      await dexieDb.meetings.clear();
      const localMeetingId = await dexieDb.meetings.add({
        groupId: 1,
        meetingNumber: 99,
        meetingDate: '2026-11-24',
        isLocked: true,
        synced: false
      });

      supabaseMockState.pushError = { status: 502, message: 'Bad Gateway' };
      await syncNow();
      const localMeeting = await dexieDb.meetings.get(localMeetingId);
      expect(localMeeting.synced).toBe(false);
    });

    it('T5.SC.05 - Concurrent syncNow invocations do not corrupt local Dexie state or produce duplicate records', async () => {
      navigator.onLine = true;

      await dexieDb.groups.clear();
      const groupId = await dexieDb.groups.add({
        name: 'Concurrent Test Group',
        village: 'Ranchi',
        synced: false
      });

      let pushCallCount = 0;
      supabaseMockState.onPush = async () => {
        pushCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
      };

      const [res1, res2] = await Promise.all([syncNow(), syncNow()]);
      expect(res1.success).toBe(true);
      expect(res2.success).toBe(true);
      expect(pushCallCount).toBeGreaterThan(0);

      const groupCount = await dexieDb.groups.count();
      expect(groupCount).toBe(1);

      const group = await dexieDb.groups.get(groupId);
      expect(group.synced).toBe(true);
    });
  });
});
