import { getAppSetting, getDatabase, setAppSetting } from './db';
import { getSharedGroupAccess } from './sync';

const SELF_MEMBER_KEY = 'self_member_sync_id';
const VERIFIED_SELF_MEMBER_KEY = 'verified_self_member_sync_id';

/**
 * The stable cloud id of the member record this device belongs to. Member
 * records have device-local numeric ids, so only `sync_id` is safe to persist
 * and match across phones.
 */
export async function getSelfMemberSyncId() {
  return getAppSetting(SELF_MEMBER_KEY);
}

export async function setSelfMemberSyncId(syncId) {
  return setAppSetting(SELF_MEMBER_KEY, syncId || null);
}

export async function setVerifiedSelfMemberSyncId(syncId) {
  await setAppSetting(SELF_MEMBER_KEY, syncId || null);
  await setAppSetting(VERIFIED_SELF_MEMBER_KEY, syncId || null);
}

export async function clearSelfMemberSyncId() {
  await setAppSetting(SELF_MEMBER_KEY, null);
  await setAppSetting(VERIFIED_SELF_MEMBER_KEY, null);
}

export async function getSelfMember(groupId = 1) {
  const syncId = await getSelfMemberSyncId();
  if (!syncId) return null;
  const db = await getDatabase();
  const rows = await db.getAllAsync(
    'SELECT * FROM members WHERE group_id = ? AND sync_id = ? LIMIT 1;',
    [Number(groupId) || 1, syncId]
  );
  return rows[0] || null;
}

/**
 * Access context shared by the tab screens.
 *   president  - add/remove members, full financial access
 *   treasurer  - full financial access
 *   sachiv     - full financial access
 *   member     - own data only, names-only roster, no financial data
 */
export async function getMemberAccessContext(groupId = 1) {
  const access = await getSharedGroupAccess();
  const role = access.role || 'member';
  const [selfMemberSyncId, verifiedSelfMemberSyncId] = role === 'member'
    ? await Promise.all([
        getSelfMemberSyncId(),
        getAppSetting(VERIFIED_SELF_MEMBER_KEY)
      ])
    : [null, null];
  const selfMember = role === 'member' && selfMemberSyncId && selfMemberSyncId === verifiedSelfMemberSyncId
    ? await getSelfMember(groupId)
    : null;
  return {
    role,
    isMember: role === 'member',
    isPresident: role === 'president',
    isTreasurer: role === 'treasurer',
    isSachiv: role === 'sachiv',
    isPrivileged: role !== 'member',
    canAddMember: role !== 'member',
    canRemoveMember: role === 'president',
    canSetMemberPin: role !== 'member',
    canManageSachivCredentials: role === 'president' || role === 'treasurer',
    canManageTreasurerCredentials: role === 'president',
    canViewFinancials: Boolean(access.canViewFinancials),
    selfMember,
    selfMemberId: selfMember?.id ?? null,
    selfMemberSyncId: selfMember?.sync_id ?? null
  };
}
