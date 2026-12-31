import { withSupabase } from 'npm:@supabase/server@1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const PRIVILEGED_ROLES = ['president', 'treasurer', 'sachiv'];
const ROLE_LABELS: Record<string, string> = {
  president: 'President',
  treasurer: 'Treasurer',
  sachiv: 'Sachiv'
};

type Role = 'president' | 'treasurer' | 'sachiv' | 'member';

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function normalizeRole(value: unknown): Role {
  const role = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (role === 'leader') return 'president';
  if (role === 'normal' || role === 'user') return 'member';
  return PRIVILEGED_ROLES.includes(role) ? (role as Role) : 'member';
}

function memberIsActive(payload: Record<string, unknown> | null | undefined) {
  const active = payload?.active;
  return active == null
    || (active !== false && active !== 0 && active !== '0' && active !== 'false');
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashClientAddress(address: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(address));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === 'PGRST202' || /does not exist|schema cache/i.test(error.message || '');
}

Deno.serve(withSupabase({ auth: 'none', cors: { headers: corsHeaders } }, async (request, { supabaseAdmin: admin }) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' });
  }

  const configuredCode = (Deno.env.get('SHG_JOIN_CODE') || '').trim();
  const configuredGroupId = Number(Deno.env.get('SHG_DATABASE_GROUP_ID') || '1');
  const configuredPin = (Deno.env.get('SHG_JOIN_PIN') || '').trim();
  if (!Number.isSafeInteger(configuredGroupId) || configuredGroupId < 1) {
    console.error('Join-group function group id secret is invalid.');
    return jsonResponse(503, { error: 'Group access is not configured.' });
  }

  let input: {
    action?: unknown;
    shgCode?: unknown;
    pin?: unknown;
    role?: unknown;
    roleId?: unknown;
    rolePassword?: unknown;
    targetRole?: unknown;
    loginId?: unknown;
    memberName?: unknown;
    memberPin?: unknown;
    memberSyncId?: unknown;
  };
  try {
    input = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Invalid request body.' });
  }

  const baseGroupColumns = 'id,shg_code,name,village,meeting_day,weekly_saving,interest_rate,late_fine,max_loan_multiple';
  const secureGroupColumns = `${baseGroupColumns},pin_hash,pin_salt,financial_key`;

  let group: Record<string, unknown> | null = null;
  let groupError: { message: string; code?: string } | null = null;
  const secureLookup = await admin
    .from('groups')
    .select(secureGroupColumns)
    .eq('id', configuredGroupId)
    .maybeSingle();
  group = secureLookup.data as Record<string, unknown> | null;
  groupError = secureLookup.error;
  if (groupError) {
    console.warn('Secure group columns are unavailable; falling back to legacy columns.', groupError.message);
    const legacyLookup = await admin
      .from('groups')
      .select(baseGroupColumns)
      .eq('id', configuredGroupId)
      .maybeSingle();
    group = legacyLookup.data as Record<string, unknown> | null;
    groupError = legacyLookup.error;
  }
  if (groupError) {
    console.error('Unable to load the configured SHG.', groupError.message);
    return jsonResponse(503, { error: 'Unable to load this SHG right now.' });
  }
  if (!group) {
    return jsonResponse(404, { error: 'The configured SHG was not found. Apply the latest database migration.' });
  }

  const groupId = Number(group.id);
  const storedCode = typeof group.shg_code === 'string' ? group.shg_code.trim() : '';
  const expectedCode = storedCode || configuredCode;
  if (!/^\d{6}$/.test(expectedCode)) {
    console.error('No valid 6-digit SHG code is configured.');
    return jsonResponse(503, { error: 'SHG access is not configured. Apply the latest database migration.' });
  }

  if (input.action === 'set_member_pin') {
    const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    const memberSyncId = typeof input.memberSyncId === 'string' ? input.memberSyncId.trim() : '';
    const memberPin = typeof input.memberPin === 'string' ? input.memberPin : '';
    if (!bearer || !memberSyncId || !/^\d{6,12}$/.test(memberPin)) {
      return jsonResponse(400, { error: 'A member and a 6–12 digit PIN are required.' });
    }

    const { data: userData, error: userError } = await admin.auth.getUser(bearer);
    if (userError || !userData.user) {
      return jsonResponse(401, { error: 'President authorization is required.' });
    }
    const { data: membership, error: membershipLookupError } = await admin
      .from('group_memberships')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('group_id', groupId)
      .maybeSingle();
    if (membershipLookupError) {
      console.error('Unable to verify member PIN administrator.', membershipLookupError.message);
      return jsonResponse(503, { error: 'Unable to verify President access right now.' });
    }
    if (!['president', 'treasurer', 'sachiv'].includes(String(membership?.role || ''))) {
      return jsonResponse(403, { error: 'Only President, Treasurer, or Sachiv can set a member PIN.' });
    }

    const { data: memberRecord, error: memberError } = await admin
      .from('sync_records')
      .select('payload')
      .eq('group_id', groupId)
      .eq('table_name', 'members')
      .eq('sync_id', memberSyncId)
      .maybeSingle();
    if (memberError) {
      console.error('Unable to verify the member PIN target.', memberError.message);
      return jsonResponse(503, { error: 'Unable to load this member right now.' });
    }
    if (!memberRecord || !memberIsActive(memberRecord.payload)) {
      return jsonResponse(404, { error: 'Active member not found.' });
    }

    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = Array.from(saltBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const { error: credentialError } = await admin
      .from('member_credentials')
      .upsert(
        {
          group_id: groupId,
          member_sync_id: memberSyncId,
          pin_salt: salt,
          pin_hash: await sha256Hex(`${salt}${memberPin}`),
          active: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'group_id,member_sync_id' }
      );
    if (credentialError) {
      console.error('Unable to save member PIN credentials.', credentialError.message);
      return jsonResponse(503, { error: 'Unable to save this member PIN right now.' });
    }
    return jsonResponse(200, { success: true });
  }

  if (input.action === 'list_role_credentials') {
    const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) return jsonResponse(401, { error: 'Authorization is required.' });
    const { data: userData, error: userError } = await admin.auth.getUser(bearer);
    if (userError || !userData.user) {
      return jsonResponse(401, { error: 'Valid session is required.' });
    }
    const { data: membership, error: membershipLookupError } = await admin
      .from('group_memberships')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('group_id', groupId)
      .maybeSingle();
    if (membershipLookupError) {
      return jsonResponse(503, { error: 'Unable to verify role permissions right now.' });
    }
    const callerRole = String(membership?.role || '');
    if (callerRole !== 'president' && callerRole !== 'treasurer') {
      return jsonResponse(403, { error: 'Only President or Treasurer can view role credentials.' });
    }
    const allowedTargets = callerRole === 'president' ? ['treasurer', 'sachiv'] : ['sachiv'];
    const { data: rows, error: rowsError } = await admin
      .from('group_role_credentials')
      .select('role,login_id,active')
      .eq('group_id', groupId)
      .in('role', allowedTargets);
    if (rowsError) {
      return jsonResponse(503, { error: 'Unable to load role credentials right now.' });
    }
    return jsonResponse(200, {
      credentials: (rows || []).map((row) => ({
        role: row.role,
        loginId: row.login_id,
        active: Boolean(row.active)
      }))
    });
  }

  if (input.action === 'set_role_credentials') {
    const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    const targetRole = normalizeRole(input.targetRole);
    const loginId = typeof input.loginId === 'string' ? input.loginId.trim() : '';
    const rolePassword = typeof input.rolePassword === 'string' ? input.rolePassword : '';
    if (!bearer || (targetRole !== 'treasurer' && targetRole !== 'sachiv')) {
      return jsonResponse(400, { error: 'Target role must be treasurer or sachiv.' });
    }
    if (loginId.length < 3 || rolePassword.length < 6) {
      return jsonResponse(400, { error: 'Role ID (min 3 chars) and password (min 6 chars) are required.' });
    }

    const { data: userData, error: userError } = await admin.auth.getUser(bearer);
    if (userError || !userData.user) {
      return jsonResponse(401, { error: 'Authorization is required.' });
    }
    const { data: membership, error: membershipLookupError } = await admin
      .from('group_memberships')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('group_id', groupId)
      .maybeSingle();
    if (membershipLookupError) {
      return jsonResponse(503, { error: 'Unable to verify role permissions right now.' });
    }
    const callerRole = String(membership?.role || '');
    const canManage =
      (callerRole === 'president' && (targetRole === 'treasurer' || targetRole === 'sachiv')) ||
      (callerRole === 'treasurer' && targetRole === 'sachiv');
    if (!canManage) {
      return jsonResponse(403, {
        error: callerRole === 'treasurer'
          ? 'Treasurer can only manage Sachiv login credentials.'
          : 'You do not have permission to manage this role.'
      });
    }

    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = Array.from(saltBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const passwordHash = await sha256Hex(`${salt}${rolePassword}`);
    const { error: upsertError } = await admin
      .from('group_role_credentials')
      .upsert(
        {
          group_id: groupId,
          role: targetRole,
          login_id: loginId,
          password_salt: salt,
          password_hash: passwordHash,
          active: true
        },
        { onConflict: 'group_id,role' }
      );
    if (upsertError) {
      console.error('Unable to save role credentials.', upsertError.message);
      return jsonResponse(503, { error: 'Unable to save role credentials. Ensure Role ID is unique.' });
    }
    return jsonResponse(200, { success: true, role: targetRole, loginId });
  }

  const pinSalt = typeof group.pin_salt === 'string' ? group.pin_salt : '';
  const pinHash = typeof group.pin_hash === 'string' ? group.pin_hash.toLowerCase() : '';
  const financialKey = typeof group.financial_key === 'string' ? group.financial_key : '';
  const rateLimitSecret = pinSalt || configuredPin || 'sakhinidhi-join-rate-limit';

  const address = request.headers.get('cf-connecting-ip')
    || request.headers.get('x-forwarded-for')?.split(',')[0].trim()
    || 'unknown';
  const rateLimitHash = await hashClientAddress(address, rateLimitSecret);

  const { data: allowed, error: rateLimitError } = await admin.rpc(
    'consume_group_join_attempt',
    { p_address_hash: rateLimitHash }
  );
  if (rateLimitError && !isMissingRpc(rateLimitError)) {
    console.error('Unable to check SHG join rate limit.', rateLimitError.message);
    return jsonResponse(503, { error: 'Unable to verify group access right now.' });
  }
  if (rateLimitError && isMissingRpc(rateLimitError)) {
    console.warn('Join rate-limit RPC is missing; apply the latest database migration.');
  } else if (allowed === false) {
    return jsonResponse(429, { error: 'Too many PIN attempts. Try again in 15 minutes.' });
  }

  const shgCode = typeof input.shgCode === 'string' ? input.shgCode.trim() : '';
  const pin = typeof input.pin === 'string' ? input.pin : '';
  if (shgCode !== expectedCode || !/^\d{6,12}$/.test(pin)) {
    return jsonResponse(401, { error: 'Invalid SHG ID or group PIN.' });
  }

  let pinMatches = false;
  if (pinSalt && pinHash) {
    pinMatches = constantTimeEqual(await sha256Hex(`${pinSalt}${pin}`), pinHash);
  } else if (/^\d{6,12}$/.test(configuredPin)) {
    pinMatches = constantTimeEqual(pin, configuredPin);
  }
  if (!pinMatches) {
    return jsonResponse(401, {
      error: pinSalt || configuredPin
        ? 'Invalid SHG ID or group PIN.'
        : 'Group PIN access is not configured. Apply the latest database migration.'
    });
  }

  const role = normalizeRole(input.role);
  let memberSyncId: string | null = null;
  let selfMember: { syncId: string; name: string; role: string } | null = null;
  if (role === 'member') {
    const memberName = typeof input.memberName === 'string' ? input.memberName.trim() : '';
    const memberPin = typeof input.memberPin === 'string' ? input.memberPin : '';
    if (!memberName || !/^\d{6,12}$/.test(memberPin)) {
      return jsonResponse(401, { error: 'Enter your member name and personal PIN.' });
    }

    const { data: memberRecords, error: memberRecordsError } = await admin
      .from('sync_records')
      .select('sync_id,payload')
      .eq('group_id', groupId)
      .eq('table_name', 'members')
      .limit(2000);
    if (memberRecordsError) {
      console.error('Unable to load member sign-in records.', memberRecordsError.message);
      return jsonResponse(503, { error: 'Unable to verify member access right now.' });
    }
    const candidates = (memberRecords || []).filter(
      (record) =>
        String(record.payload?.name || '').trim().toLowerCase() === memberName.toLowerCase()
        && memberIsActive(record.payload)
    );
    if (candidates.length === 0) {
      return jsonResponse(401, { error: 'Invalid member name or personal PIN.' });
    }

    const { data: credentials, error: credentialError } = await admin
      .from('member_credentials')
      .select('member_sync_id,pin_salt,pin_hash')
      .eq('group_id', groupId)
      .eq('active', true)
      .in('member_sync_id', candidates.map((record) => record.sync_id));
    if (credentialError) {
      console.error('Unable to load member PIN credentials.', credentialError.message);
      return jsonResponse(503, { error: 'Member sign-in is not configured. Ask the President to set your PIN.' });
    }

    const matches = [];
    for (const credential of credentials || []) {
      const submittedHash = await sha256Hex(`${credential.pin_salt}${memberPin}`);
      if (constantTimeEqual(submittedHash, String(credential.pin_hash || '').toLowerCase())) {
        matches.push(credential);
      }
    }
    if (matches.length !== 1) {
      return jsonResponse(401, { error: 'Invalid member name or personal PIN.' });
    }
    memberSyncId = matches[0].member_sync_id;
    const matchedRecord = candidates.find((record) => record.sync_id === memberSyncId);
    selfMember = {
      syncId: memberSyncId,
      name: String(matchedRecord?.payload?.name || memberName).trim() || memberName,
      role: String(matchedRecord?.payload?.role || 'सदस्य').trim() || 'सदस्य'
    };
  }

  if (role !== 'member') {
    const loginId = typeof input.roleId === 'string' ? input.roleId.trim() : '';
    const rolePassword = typeof input.rolePassword === 'string' ? input.rolePassword : '';
    if (!loginId || !rolePassword) {
      return jsonResponse(401, {
        error: `Enter the ${ROLE_LABELS[role]} ID and password.`
      });
    }

    const { data: credential, error: credentialError } = await admin
      .from('group_role_credentials')
      .select('login_id,password_salt,password_hash,active')
      .eq('group_id', groupId)
      .eq('role', role)
      .maybeSingle();
    if (credentialError) {
      console.error('Unable to load role credentials.', credentialError.message);
      return jsonResponse(503, { error: 'Role login is not configured. Apply the latest database migration.' });
    }
    if (!credential || credential.active === false) {
      return jsonResponse(401, { error: `${ROLE_LABELS[role]} login is not configured for this SHG.` });
    }

    const idMatches = constantTimeEqual(
      loginId.toLowerCase(),
      String(credential.login_id || '').trim().toLowerCase()
    );
    const passwordMatches = constantTimeEqual(
      await sha256Hex(`${credential.password_salt}${rolePassword}`),
      String(credential.password_hash || '').toLowerCase()
    );
    if (!idMatches || !passwordMatches) {
      return jsonResponse(401, { error: `Invalid ${ROLE_LABELS[role]} ID or password.` });
    }
  }

  const memberAccountId = role === 'member'
    ? (await sha256Hex(`${groupId}:${memberSyncId}`)).slice(0, 24)
    : '';
  const email = role === 'member'
    ? `shg-${groupId}-member-${memberAccountId}@sakhinidhi.invalid`
    : `shg-${groupId}-${role}@sakhinidhi.invalid`;
  let { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email
  });
  if (linkError) {
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { group_id: groupId, role, member_sync_id: memberSyncId }
    });
    if (createError && createError.code !== 'email_exists') {
      console.error('Unable to create the SHG auth account.', createError.message);
      return jsonResponse(503, { error: 'Unable to establish SHG access right now.' });
    }
    const generated = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    linkData = generated.data;
    linkError = generated.error;
  }
  if (linkError || !linkData?.properties?.hashed_token || !linkData.user?.id) {
    console.error('Unable to generate an SHG login token.', linkError?.message || 'Missing token data.');
    return jsonResponse(503, { error: 'Unable to establish SHG access right now.' });
  }

  const { error: membershipError } = await admin
    .from('group_memberships')
    .upsert(
      { user_id: linkData.user.id, group_id: groupId, role, member_sync_id: memberSyncId },
      { onConflict: 'user_id,group_id' }
    );
  if (membershipError) {
    console.error('Unable to assign SHG membership.', membershipError.message);
    return jsonResponse(503, { error: 'Unable to establish SHG access right now.' });
  }

  const canViewFinancials = role !== 'member' && Boolean(financialKey);
  if (role !== 'member' && !financialKey) {
    console.warn('A financial key is missing for a privileged role; apply the latest database migration.');
  }

  return jsonResponse(200, {
    email,
    tokenHash: linkData.properties.hashed_token,
    role,
    memberSyncId,
    selfMember,
    canViewFinancials,
    financialKey: canViewFinancials ? financialKey : null,
    group: {
      id: groupId,
      shgCode: expectedCode,
      name: group.name,
      village: group.village,
      meetingDay: group.meeting_day || 'Thursday',
      weeklySaving: Number(group.weekly_saving) || 100,
      interestRate: Number(group.interest_rate) || 2,
      lateFine: Number(group.late_fine) || 10,
      maxLoanMultiple: Number(group.max_loan_multiple) || 3,
      role,
      canViewFinancials
    }
  });
}));
