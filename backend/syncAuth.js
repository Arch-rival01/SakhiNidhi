import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 30;

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decode(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest('base64url');
}

export function createGroupToken({ groupId, shgCode }, secret, now = Date.now()) {
  if (!secret || secret.length < 32) {
    throw new Error('SYNC_JWT_SECRET must contain at least 32 characters');
  }
  const issuedAt = Math.floor(now / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    groupId: Number(groupId),
    shgCode: String(shgCode),
    iat: issuedAt,
    exp: issuedAt + TOKEN_LIFETIME_SECONDS
  });
  const unsigned = `${header}.${payload}`;
  return `${unsigned}.${signature(unsigned, secret)}`;
}

export function verifyGroupToken(token, secret, now = Date.now()) {
  if (!secret || secret.length < 32 || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = signature(unsigned, secret);
  const actualBytes = Buffer.from(parts[2]);
  const expectedBytes = Buffer.from(expected);
  if (
    actualBytes.length !== expectedBytes.length ||
    !timingSafeEqual(actualBytes, expectedBytes)
  ) {
    return null;
  }

  try {
    const header = decode(parts[0]);
    const payload = decode(parts[1]);
    const nowSeconds = Math.floor(now / 1000);
    if (
      header.alg !== 'HS256' ||
      !Number.isSafeInteger(payload.groupId) ||
      payload.groupId <= 0 ||
      !/^\d{6}$/.test(payload.shgCode) ||
      !Number.isSafeInteger(payload.exp) ||
      payload.exp <= nowSeconds
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function verifyJoinPin(candidate, configuredPin) {
  if (
    typeof candidate !== 'string' ||
    typeof configuredPin !== 'string' ||
    !/^\d{6,12}$/.test(configuredPin) ||
    !/^\d{6,12}$/.test(candidate)
  ) {
    return false;
  }

  const candidateBytes = Buffer.from(candidate);
  const configuredBytes = Buffer.from(configuredPin);
  return (
    candidateBytes.length === configuredBytes.length &&
    timingSafeEqual(candidateBytes, configuredBytes)
  );
}
