import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../../src/lib/db';
import { syncNow, isSyncConfigured, setLocalDemoMode, subscribeSyncStatus, authorizeGroup, clearGroupAuthorization, getFinancialAccess } from '../../src/lib/sync';
import { supabaseMockState } from '../mocks/supabase.mock.js';

const serverTime = '2026-12-09T00:00:00.000Z';

function mockSyncFetch(records = []) {
  supabaseMockState.records = records;
  return supabaseMockState.pushed;
}

describe('Tier 1: Authenticated cross-device sync', () => {
  beforeEach(async () => {
    setLocalDemoMode(false);
    await Promise.all([
      db.groups.clear(),
      db.members.clear(),
      db.meetings.clear(),
      db.attendance.clear(),
      db.savings.clear(),
      db.loans.clear(),
      db.repayments.clear(),
      db.fines.clear(),
      db.audit_log.clear()
    ]);
    vi.restoreAllMocks();
    localStorage.setItem('sakhinidhi_sync_group_id', '1');
    navigator.onLine = true;
  });

  it('uses the configured Supabase client for cloud sync', () => {
    expect(isSyncConfigured()).toBe(true);
  });

  it('sends role credentials to join-group and stores the financial key only for privileged roles', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-treasurer@sakhinidhi.invalid',
      tokenHash: 'role-token-hash',
      role: 'treasurer',
      financialKey: 'test-financial-key',
      group: {
        id: 1,
        shgCode: '123456',
        name: 'Sakhi Group',
        village: 'Ranchi',
        meetingDay: 'Thursday',
        weeklySaving: 100,
        interestRate: 2,
        lateFine: 10,
        maxLoanMultiple: 3
      }
    };

    const group = await authorizeGroup('123456', '123456', {
      role: 'treasurer',
      roleId: 'TREAS-1002',
      rolePassword: 'Treasurer@2026'
    });

    expect(supabaseMockState.invokeArgs).toMatchObject({
      functionName: 'join-group',
      options: {
        body: {
          shgCode: '123456',
          pin: '123456',
          role: 'treasurer',
          roleId: 'TREAS-1002',
          rolePassword: 'Treasurer@2026'
        }
      }
    });
    expect(group.role).toBe('treasurer');
    expect(group.canViewFinancials).toBe(true);
    expect(getFinancialAccess()).toMatchObject({
      role: 'treasurer',
      canViewFinancials: true,
      financialKey: 'test-financial-key'
    });

    await clearGroupAuthorization();
  });

  it('never keeps a financial key when signing in as a normal member', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-member@sakhinidhi.invalid',
      tokenHash: 'member-token-hash',
      role: 'member',
      memberSyncId: 'member-1',
      financialKey: null,
      group: {
        id: 1,
        shgCode: '123456',
        name: 'Sakhi Group',
        village: 'Ranchi',
        meetingDay: 'Thursday',
        weeklySaving: 100,
        interestRate: 2,
        lateFine: 10,
        maxLoanMultiple: 3
      }
    };

    const group = await authorizeGroup('123456', '123456', {
      role: 'member',
      memberName: 'Sita Hansda',
      memberPin: '112233'
    });
    expect(supabaseMockState.invokeArgs.options.body).toEqual({
      shgCode: '123456',
      pin: '123456',
      role: 'member',
      memberName: 'Sita Hansda',
      memberPin: '112233'
    });
    expect(group.role).toBe('member');
    expect(group.canViewFinancials).toBe(false);
    expect(getFinancialAccess()).toMatchObject({
      role: 'member',
      canViewFinancials: false,
      financialKey: null
    });
    expect(localStorage.getItem('sakhinidhi_financial_key')).toBeNull();

    await clearGroupAuthorization();
  });

  it('blocks sync while offline and reports the offline state', async () => {
    navigator.onLine = false;
    let receivedState;
    const unsubscribe = subscribeSyncStatus((state) => {
      receivedState = state;
    });

    const result = await syncNow();
    expect(result.success).toBe(false);
    expect(result.reason).toBe('Device is offline');
    expect(receivedState.status).toBe('offline');
    unsubscribe();
  });

  it('keeps local demo changes off Supabase', async () => {
    setLocalDemoMode(true);
    try {
      const result = await syncNow();
      expect(result).toMatchObject({ success: false, demoMode: true });
      expect(supabaseMockState.pushed).toHaveLength(0);
    } finally {
      setLocalDemoMode(false);
    }
  });

  it('pushes stable IDs and relationship references, then marks sent rows synced', async () => {
    localStorage.setItem('sakhinidhi_authorized_role', 'treasurer');
    const groupId = await db.groups.add({
      name: 'Sakhi Group',
      village: 'Ranchi',
      weeklySaving: 100,
      synced: false
    });
    localStorage.setItem('sakhinidhi_sync_group_id', String(groupId));
    const memberId = await db.members.add({
      groupId,
      name: 'Anita Devi',
      role: 'member',
      synced: false
    });
    const meetingId = await db.meetings.add({
      groupId,
      meetingNumber: 1,
      meetingDate: '2026-12-01',
      isLocked: true,
      synced: false
    });
    await db.attendance.add({ meetingId, memberId, status: 'present', synced: false });

    const pushed = mockSyncFetch();
    const result = await syncNow();

    expect(result.success).toBe(true);
    expect(result.syncedCount).toBe(4);
    const member = pushed.find((record) => record.table_name === 'members');
    const attendance = pushed.find((record) => record.table_name === 'attendance');
    expect(member.sync_id).toContain(':members:');
    expect(member.refs.groupId).toBe('group:123456');
    expect(attendance.refs.meetingId).toBe(pushed.find((record) => record.table_name === 'meetings').sync_id);
    expect(attendance.refs.memberId).toBe(member.sync_id);
    expect((await db.members.get(memberId)).synced).toBe(true);
  });

  it('imports related records using sync references instead of colliding numeric IDs', async () => {    await db.groups.put({
      id: 1,
      syncId: 'group:123456',
      name: 'Sakhi Group',
      village: 'Ranchi',
      synced: true
    });
    const records = [
      {
        table_name: 'members',
        sync_id: 'phone-b:members:12',
        payload: { name: 'Remote Member', role: 'member', active: true },
        refs: { groupId: 'group:123456' },
        updated_at: serverTime
      },
      {
        table_name: 'meetings',
        sync_id: 'phone-b:meetings:4',
        payload: { meeting_number: 4, meeting_date: '2026-12-01', is_locked: true },
        refs: { groupId: 'group:123456' },
        updated_at: serverTime
      },
      {
        table_name: 'attendance',
        sync_id: 'phone-b:attendance:21',
        payload: { status: 'present', date: '2026-12-01' },
        refs: { meetingId: 'phone-b:meetings:4', memberId: 'phone-b:members:12' },
        updated_at: serverTime
      }
    ];
    mockSyncFetch(records);

    const result = await syncNow();
    const member = await db.members.where('syncId').equals('phone-b:members:12').first();
    const meeting = await db.meetings.where('syncId').equals('phone-b:meetings:4').first();
    const attendance = await db.attendance.where('syncId').equals('phone-b:attendance:21').first();

    expect(result.success).toBe(true);
    expect(member.groupId).toBe(1);
    expect(meeting.groupId).toBe(1);
    expect(attendance.meetingId).toBe(meeting.id);
    expect(attendance.memberId).toBe(member.id);
    expect(attendance.synced).toBe(true);
  });

  it('skips an orphaned record instead of failing the whole pull', async () => {
    await db.groups.put({
      id: 1,
      syncId: 'group:123456',
      name: 'Sakhi Group',
      village: 'Ranchi',
      synced: true
    });
    const records = [
      {
        table_name: 'members',
        sync_id: 'phone-b:members:12',
        payload: { name: 'Remote Member', role: 'member', active: true },
        refs: { groupId: 'group:123456' },
        updated_at: serverTime
      },
      {
        table_name: 'meetings',
        sync_id: 'phone-b:meetings:4',
        payload: { meeting_number: 4, meeting_date: '2026-12-01', is_locked: true },
        refs: { groupId: 'group:123456' },
        updated_at: serverTime
      },
      {
        table_name: 'attendance',
        sync_id: 'phone-b:attendance:21',
        payload: { status: 'present', date: '2026-12-01' },
        refs: { meetingId: 'phone-b:meetings:4', memberId: 'phone-b:members:12' },
        updated_at: serverTime
      },
      {
        table_name: 'attendance',
        sync_id: 'legacy:attendance:257',
        payload: { status: 'present', date: '2026-11-01' },
        refs: { meetingId: 'phone-b:meetings:4', memberId: 'legacy:members:11' },
        updated_at: serverTime
      }
    ];
    mockSyncFetch(records);

    const result = await syncNow();
    const valid = await db.attendance.where('syncId').equals('phone-b:attendance:21').first();
    const orphan = await db.attendance.where('syncId').equals('legacy:attendance:257').first();

    expect(result.success).toBe(true);
    expect(valid).toBeTruthy();
    expect(orphan).toBeUndefined();
  });

  it('does not upload child records that reference a member a normal user cannot push', async () => {
    localStorage.setItem('sakhinidhi_authorized_role', 'member');
    const groupId = await db.groups.add({
      name: 'Sakhi Group',
      village: 'Ranchi',
      weeklySaving: 100,
      syncId: 'group:123456',
      synced: true
    });
    localStorage.setItem('sakhinidhi_sync_group_id', String(groupId));
    const memberId = await db.members.add({
      groupId,
      name: 'Local Only Member',
      role: 'member',
      synced: false
    });
    await db.loans.add({
      groupId,
      memberId,
      principal: 5000,
      interestRate: 2,
      tenureMonths: 4,
      disbursedDate: '2026-12-01',
      status: 'active',
      synced: false
    });
    await db.audit_log.add({
      groupId,
      action: 'test',
      timestamp: serverTime,
      synced: false
    });

    const pushed = mockSyncFetch();
    const result = await syncNow();

    expect(result.success).toBe(true);
    expect(pushed.some((record) => record.table_name === 'members')).toBe(false);
    expect(pushed.some((record) => record.table_name === 'loans')).toBe(false);
    expect(pushed.some((record) => record.table_name === 'audit_log')).toBe(true);
  });
});
