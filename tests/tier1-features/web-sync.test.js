import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../../src/lib/db';
import { syncNow, isSyncConfigured, subscribeSyncStatus } from '../../src/lib/sync';

const serverTime = '2026-12-06T00:00:00.000Z';

function mockSyncFetch(records = []) {
  const pushed = [];
  globalThis.fetch = vi.fn(async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.action === 'push') {
      pushed.push(...body.records);
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, serverTime })
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, records, serverTime })
    };
  });
  return pushed;
}

describe('Tier 1: Authenticated cross-device sync', () => {
  beforeEach(async () => {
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
    localStorage.setItem('sakhinidhi_sync_token', 'test-group-token');
    localStorage.setItem('sakhinidhi_sync_group_id', '1');
    navigator.onLine = true;
  });

  it('keeps the backend sync endpoint configured', () => {
    expect(isSyncConfigured()).toBe(true);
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

  it('pushes stable IDs and relationship references, then marks sent rows synced', async () => {
    const groupId = await db.groups.add({
      name: 'Sakhi Group',
      village: 'Ranchi',
      weeklySaving: 100,
      synced: false
    });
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
    const member = pushed.find((record) => record.tableName === 'members');
    const attendance = pushed.find((record) => record.tableName === 'attendance');
    expect(member.syncId).toContain(':members:');
    expect(member.refs.groupId).toBe('group:123456');
    expect(attendance.refs.meetingId).toBe(pushed.find((record) => record.tableName === 'meetings').syncId);
    expect(attendance.refs.memberId).toBe(member.syncId);
    expect((await db.members.get(memberId)).synced).toBe(true);
  });

  it('imports related records using sync references instead of colliding numeric IDs', async () => {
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
});
