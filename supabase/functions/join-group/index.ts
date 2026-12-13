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
    shgCode?: unknown;
    pin?: unknown;
    role?: unknown;
    roleId?: unknown;
    rolePassword?: unknown;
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

  // Use a distinct auth account per role so RLS can trust the membership role.
  // All devices signing in with the same post share that post's capability set,
  // while a normal member device never inherits a privileged membership.
  const email = `shg-${groupId}-${role}@sakhinidhi.invalid`;
  let { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email
  });
  if (linkError) {
    const { error: createError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { group_id: groupId }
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
      { user_id: linkData.user.id, group_id: groupId, role },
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
