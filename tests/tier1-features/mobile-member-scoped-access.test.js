import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../mobile/src/services/supabase.js', async () => {
  const mock = await import('../mocks/supabase.mock.js');
  return { supabase: mock.createClient(), isSupabaseConfigured: true };
});

import { addMember, getDatabase, setAppSetting, subscribeLocalDbMutations } from '../../mobile/src/services/db.js';
import {
  clearSelfMemberSyncId,
  getMemberAccessContext,
  setVerifiedSelfMemberSyncId
} from '../../mobile/src/services/memberIdentity.js';
import {
  clearSharedGroupAuthorization,
  clearUnverifiedMemberCache,
  hasSharedGroupAuthorization,
  joinSharedGroup,
  setMemberAccessPin,
  setMobileLocalDemoMode,
  syncMobileWithCloud
} from '../../mobile/src/services/sync.js';
import { resetSupabaseMock, supabaseMockState } from '../mocks/supabase.mock.js';

const mockGroup = {
  id: 1,
  shgCode: '123456',
  name: 'Sakhi Group',
  village: 'Ranchi',
  meetingDay: 'Thursday',
  weeklySaving: 100,
  interestRate: 2,
  lateFine: 10,
  maxLoanMultiple: 3
};

describe('Tier 1: Mobile Member-Scoped Access & Per-Member PIN Security', () => {
  let db;

  beforeEach(async () => {
    resetSupabaseMock();
    setMobileLocalDemoMode(false);
    db = await getDatabase();
    await clearSharedGroupAuthorization();
    await clearSelfMemberSyncId();
    await setAppSetting('sync_group_id', '1');
  });

  it('grants privileged access context for president/treasurer/sachiv without selfMember constraint', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-president@sakhinidhi.invalid',
      tokenHash: 'pres-token-hash',
      role: 'president',
      canViewFinancials: true,
      financialKey: 'test-financial-key',
      group: mockGroup
    };
    await joinSharedGroup('123456', '654321', {
      role: 'president',
      roleId: 'president',
      rolePassword: 'secret'
    });

    const ctx = await getMemberAccessContext(1);
    expect(ctx.role).toBe('president');
    expect(ctx.isPresident).toBe(true);
    expect(ctx.isPrivileged).toBe(true);
    expect(ctx.isMember).toBe(false);
    expect(ctx.canViewFinancials).toBe(true);
    expect(ctx.selfMember).toBeNull();
  });

  it('scopes normal member context strictly to verified selfMemberSyncId', async () => {
    await setAppSetting('member_role', 'member');
    await setAppSetting('can_view_financials', 'false');

    const member = await addMember({ group_id: 1, name: 'Sita Hansda' });
    await db.runAsync('UPDATE members SET sync_id = ? WHERE id = ?;', ['sync-sita-1', member.id]);

    // Before verification, selfMember must remain null
    await setAppSetting('self_member_sync_id', 'sync-sita-1');
    const unverifiedCtx = await getMemberAccessContext(1);
    expect(unverifiedCtx.isMember).toBe(true);
    expect(unverifiedCtx.selfMember).toBeNull();

    // After verified login binding, selfMember resolves cleanly
    await setVerifiedSelfMemberSyncId('sync-sita-1');
    const verifiedCtx = await getMemberAccessContext(1);
    expect(verifiedCtx.selfMember).toMatchObject({
      id: member.id,
      name: 'Sita Hansda',
      sync_id: 'sync-sita-1'
    });
    expect(verifiedCtx.selfMemberSyncId).toBe('sync-sita-1');
  });

  it('clearUnverifiedMemberCache wipes local financial tables and audit logs', async () => {
    const m1 = await addMember({ group_id: 1, name: 'Member One', phone: '9876543210' });
    await db.runAsync(
      'INSERT INTO savings (member_id, amount, date, synced) VALUES (?, 500, ?, 1);',
      [m1.id, '2026-12-13']
    );
    await db.runAsync(
      'INSERT INTO loans (group_id, member_id, principal, disbursed_date, status, synced) VALUES (1, ?, 2000, ?, ?, 1);',
      [m1.id, '2026-12-13', 'active']
    );

    await clearUnverifiedMemberCache();

    expect(await db.getAllAsync('SELECT * FROM savings;')).toHaveLength(0);
    expect(await db.getAllAsync('SELECT * FROM loans;')).toHaveLength(0);
    expect(await db.getAllAsync('SELECT * FROM audit_log;')).toHaveLength(0);
  });

  it('allows President to set a personal 6-12 digit PIN for a synced member', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-president@sakhinidhi.invalid',
      tokenHash: 'pres-token-hash',
      role: 'president',
      canViewFinancials: true,
      financialKey: 'test-financial-key',
      group: mockGroup
    };
    await joinSharedGroup('123456', '654321', {
      role: 'president',
      roleId: 'president',
      rolePassword: 'secret'
    });

    const member = await addMember({ group_id: 1, name: 'Parvati Murmu' });
    await db.runAsync('UPDATE members SET sync_id = ? WHERE id = ?;', ['sync-parvati-2', member.id]);

    supabaseMockState.joinResult = { success: true };
    await setMemberAccessPin(member.id, '778899');

    expect(supabaseMockState.invokeArgs).toEqual({
      functionName: 'join-group',
      options: {
        body: {
          action: 'set_member_pin',
          memberSyncId: 'sync-parvati-2',
          memberPin: '778899'
        }
      }
    });

    await expect(setMemberAccessPin(member.id, '12')).rejects.toThrow('Member PIN must contain 6–12 digits.');
  });

  it('member joinSharedGroup binds self_member_sync_id and blocks unlinked sync', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-member-xyz@sakhinidhi.invalid',
      tokenHash: 'member-token-hash',
      role: 'member',
      memberSyncId: 'sync-sita-1',
      canViewFinancials: false,
      financialKey: null,
      group: mockGroup
    };

    const group = await joinSharedGroup('123456', '654321', {
      role: 'member',
      memberName: 'Sita Hansda',
      memberPin: '112233'
    });
    expect(group.role).toBe('member');
    expect(group.canViewFinancials).toBe(false);

    // Syncing without self_member_sync_id fails closed
    await clearSelfMemberSyncId();
    const res = await syncMobileWithCloud();
    expect(res.success).toBe(false);
    expect(res.unauthorized).toBe(true);
  });

  it('serializes setAppSetting without nested withTransactionAsync during concurrent writes', async () => {
    const txSpy = vi.spyOn(db, 'withTransactionAsync');
    await Promise.all([
      setAppSetting('member_role', 'president'),
      setAppSetting('can_view_financials', '1'),
      setAppSetting('sync_group_id', '1')
    ]);
    expect(txSpy).not.toHaveBeenCalled();
    txSpy.mockRestore();
  });

  it('preserves member positions (role) across devices and fires local mutation notifications', async () => {
    const mutations = [];
    const unsub = subscribeLocalDbMutations((table) => mutations.push(table));
    const sachiv = await addMember({ group_id: 1, name: 'Parvati Murmu', role: 'सचिव' });
    unsub();
    expect(mutations).toContain('members');

    await db.runAsync('UPDATE members SET sync_id = ? WHERE id = ?;', ['sync-parvati-sachiv', sachiv.id]);
    await clearUnverifiedMemberCache();

    const rows = await db.getAllAsync('SELECT * FROM members WHERE id = ?;', [sachiv.id]);
    expect(rows[0].role).toBe('सचिव');

    supabaseMockState.joinResult = {
      email: 'shg-1-member-xyz@sakhinidhi.invalid',
      tokenHash: 'member-token-hash',
      role: 'member',
      memberSyncId: 'sync-sita-self',
      selfMember: {
        syncId: 'sync-sita-self',
        name: 'Sita Hansda',
        role: 'कोषाध्यक्ष'
      },
      canViewFinancials: false,
      financialKey: null,
      group: mockGroup
    };

    await joinSharedGroup('123456', '654321', {
      role: 'member',
      memberName: 'Sita Hansda',
      memberPin: '112233'
    });

    const ctx = await getMemberAccessContext(1);
    expect(ctx.selfMember).toMatchObject({
      name: 'Sita Hansda',
      role: 'कोषाध्यक्ष',
      sync_id: 'sync-sita-self'
    });
  });

  it('normal member syncMobileWithCloud pushes ONLY self CKYC record with unverified status', async () => {
    supabaseMockState.joinResult = {
      email: 'shg-1-member-self@sakhinidhi.invalid',
      tokenHash: 'member-token-hash',
      role: 'member',
      memberSyncId: 'sync-self-member',
      selfMember: {
        syncId: 'sync-self-member',
        name: 'Self Member',
        role: 'सदस्य'
      },
      canViewFinancials: false,
      financialKey: null,
      group: mockGroup
    };

    await joinSharedGroup('123456', '654321', {
      role: 'member',
      memberName: 'Self Member',
      memberPin: '112233'
    });

    const other = await addMember({ group_id: 1, name: 'Other Member' });
    await db.runAsync(
      "UPDATE members SET sync_id = 'sync-other-member', ckyc_status = 'verified', is_sachiv_verified = 1, synced = 0 WHERE id = ?;",
      [other.id]
    );
    await db.runAsync(
      "UPDATE members SET aadhar_number = '123412341234', ckyc_status = 'verified', is_sachiv_verified = 1, synced = 0 WHERE sync_id = 'sync-self-member';"
    );

    await syncMobileWithCloud();

    const pushedMembers = supabaseMockState.pushed.filter((r) => r.table_name === 'members');
    expect(pushedMembers.length).toBe(1);
    expect(pushedMembers[0].sync_id).toBe('sync-self-member');
    expect(pushedMembers[0].payload.is_sachiv_verified).toBe(false);
    expect(pushedMembers[0].payload.ckyc_status).not.toBe('verified');
  });

  it('keeps hasSharedGroupAuthorization true when offline (getSession null) until explicit logout', async () => {
    await setAppSetting('sync_group_id', '1');
    await setAppSetting('member_role', 'member');
    supabaseMockState.session = null;

    const authorizedOffline = await hasSharedGroupAuthorization();
    expect(authorizedOffline).toBe(true);

    await clearSharedGroupAuthorization();
    const afterLogout = await hasSharedGroupAuthorization();
    expect(afterLogout).toBe(false);
  });

  it('enforces role hierarchy permissions for president, treasurer, sachiv, and member', async () => {
    await setAppSetting('member_role', 'president');
    const pres = await getMemberAccessContext(1);
    expect(pres.canAddMember).toBe(true);
    expect(pres.canSetMemberPin).toBe(true);
    expect(pres.canManageTreasurerCredentials).toBe(true);
    expect(pres.canManageSachivCredentials).toBe(true);

    await setAppSetting('member_role', 'treasurer');
    const treas = await getMemberAccessContext(1);
    expect(treas.isTreasurer).toBe(true);
    expect(treas.canAddMember).toBe(true);
    expect(treas.canSetMemberPin).toBe(true);
    expect(treas.canManageTreasurerCredentials).toBe(false);
    expect(treas.canManageSachivCredentials).toBe(true);

    await setAppSetting('member_role', 'sachiv');
    const sachiv = await getMemberAccessContext(1);
    expect(sachiv.isSachiv).toBe(true);
    expect(sachiv.canAddMember).toBe(true);
    expect(sachiv.canSetMemberPin).toBe(true);
    expect(sachiv.canManageTreasurerCredentials).toBe(false);
    expect(sachiv.canManageSachivCredentials).toBe(false);

    await setAppSetting('member_role', 'member');
    const mem = await getMemberAccessContext(1);
    expect(mem.canAddMember).toBe(false);
    expect(mem.canSetMemberPin).toBe(false);
  });

  it('parses SET_ALL_SAVINGS voice command across Hindi, English, and Santali', async () => {
    const { parseMeetingVoiceCommand } = await import('../../mobile/src/services/voice.js');
    expect(parseMeetingVoiceCommand('all 200', [])).toMatchObject({ type: 'SET_ALL_SAVINGS', amount: 200 });
    expect(parseMeetingVoiceCommand('सभी को 150 रुपये', [])).toMatchObject({ type: 'SET_ALL_SAVINGS', amount: 150 });
    expect(parseMeetingVoiceCommand('sabko 100', [])).toMatchObject({ type: 'SET_ALL_SAVINGS', amount: 100 });
    expect(parseMeetingVoiceCommand('ᱡᱚᱛᱚ 250', [])).toMatchObject({ type: 'SET_ALL_SAVINGS', amount: 250 });
  });
});
