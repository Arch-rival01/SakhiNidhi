/**
 * Mobile encryption helpers for SHG financial data.
 *
 * Uses the same PBKDF2-SHA256 + AES-256-CBC + PKCS7 parameters as the web
 * client (`src/lib/financeCrypto.js`) so encrypted member records sync cleanly
 * between web, Android, and iOS.
 *
 * Only devices that signed in as President, Treasurer, or Sachiv receive the
 * group financial key from the `join-group` Edge Function. Normal members can
 * pull records from Supabase but cannot decrypt the financial fields.
 */
import CryptoJS from 'crypto-js';

export const FINANCE_ENC_PREFIX = 'enc:v1:';
export const FINANCE_HASH_PREFIX = 'sha256:';
const PBKDF2_ITERATIONS = 100000;
const SALT_PREFIX = 'sakhinidhi:financial-key:v1:';
const HASH_PREFIX = 'sakhinidhi:financial-hash:v1:';
const derivedKeyCache = new Map();

export const FINANCIAL_MEMBER_FIELDS = [
  'aadhaar_number',
  'pan_number',
  'account_number',
  'ckyc_number',
  'bank_name',
  'ifsc_code',
  'photo_doc',
  'aadhaar_doc',
  'pan_doc',
  'signature_doc',
  'bank_passbook_doc'
];

export const FINANCIAL_HASH_FIELDS = [
  'aadhaar_number',
  'pan_number',
  'account_number',
  'ckyc_number'
];

function deriveAesKey(secret, groupId) {
  const cacheKey = `${groupId || 1}:${secret}`;
  if (derivedKeyCache.has(cacheKey)) return derivedKeyCache.get(cacheKey);
  const key = CryptoJS.PBKDF2(
    String(secret),
    CryptoJS.enc.Utf8.parse(`${SALT_PREFIX}${groupId || 1}`),
    {
      keySize: 256 / 32,
      iterations: PBKDF2_ITERATIONS,
      hasher: CryptoJS.algo.SHA256
    }
  );
  derivedKeyCache.set(cacheKey, key);
  return key;
}

function randomWordArray(sizeInBytes) {
  try {
    const cryptoApi = globalThis.crypto;
    if (cryptoApi?.getRandomValues) {
      const bytes = cryptoApi.getRandomValues(new Uint8Array(sizeInBytes));
      return CryptoJS.lib.WordArray.create(bytes);
    }
  } catch {
    // Fall through to the deterministic entropy mixer below.
  }
  const words = [];
  let seed = `${Date.now()}:${Math.random()}:${Math.random()}:${Math.random()}`;
  while (words.length * 4 < sizeInBytes) {
    const digest = CryptoJS.SHA256(`${seed}:${words.length}`);
    words.push(...digest.words);
    seed = digest.toString(CryptoJS.enc.Hex);
  }
  return CryptoJS.lib.WordArray.create(words.slice(0, Math.ceil(sizeInBytes / 4)), sizeInBytes);
}

export function isEncryptedFinanceValue(value) {
  return typeof value === 'string' && value.startsWith(FINANCE_ENC_PREFIX);
}

export function encryptFinanceValue(plaintext, secret, groupId) {
  if (!secret) {
    throw new Error('A financial access key is required to encrypt SHG data.');
  }
  const key = deriveAesKey(secret, groupId);
  const iv = randomWordArray(16);
  const encrypted = CryptoJS.AES.encrypt(
    CryptoJS.enc.Utf8.parse(String(plaintext)),
    key,
    { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
  );
  return `${FINANCE_ENC_PREFIX}${CryptoJS.enc.Base64.stringify(iv)}.${CryptoJS.enc.Base64.stringify(encrypted.ciphertext)}`;
}

export function decryptFinanceValue(payload, secret, groupId) {
  if (!isEncryptedFinanceValue(payload)) return payload;
  if (!secret) {
    throw new Error('A financial access key is required to read SHG data.');
  }
  const body = payload.slice(FINANCE_ENC_PREFIX.length);
  const separator = body.indexOf('.');
  if (separator <= 0) throw new Error('Encrypted SHG data is malformed.');
  const iv = CryptoJS.enc.Base64.parse(body.slice(0, separator));
  const ciphertext = CryptoJS.enc.Base64.parse(body.slice(separator + 1));
  const key = deriveAesKey(secret, groupId);
  const decrypted = CryptoJS.AES.decrypt(
    CryptoJS.lib.CipherParams.create({ ciphertext }),
    key,
    { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
  );
  const text = decrypted.toString(CryptoJS.enc.Utf8);
  if (!text) throw new Error('Unable to decrypt SHG financial data.');
  return text;
}

export function normalizeFinanceValue(value) {
  return String(value ?? '').replace(/\s+/g, '').trim().toUpperCase();
}

export function hashFinanceValue(value, secret, groupId) {
  const digest = CryptoJS.SHA256(
    `${HASH_PREFIX}${secret}:${groupId || 1}:${normalizeFinanceValue(value)}`
  );
  return `${FINANCE_HASH_PREFIX}${digest.toString(CryptoJS.enc.Hex)}`;
}

/**
 * Replace plaintext financial fields with ciphertext envelopes and keyed
 * hashes. With no key the sensitive fields are dropped so a normal member can
 * never upload plaintext financial data.
 */
export async function protectMemberPayload(payload, secret, groupId) {
  const next = { ...payload };
  for (const field of FINANCIAL_MEMBER_FIELDS) {
    const value = next[field];
    delete next[field];
    delete next[`${field}_hash`];
    if (value === undefined || value === null || value === '') continue;
    if (!secret) continue;
    next[field] = encryptFinanceValue(String(value), secret, groupId);
    if (FINANCIAL_HASH_FIELDS.includes(field)) {
      next[`${field}_hash`] = hashFinanceValue(value, secret, groupId);
    }
  }
  if (secret) next.financial_data_encrypted = true;
  return next;
}

/**
 * Decrypt a pulled member payload. Unauthorized devices keep only the
 * non-financial fields (name, phone, address, pincode).
 */
export async function unprotectMemberPayload(payload, secret, groupId) {
  const next = { ...payload };
  for (const field of FINANCIAL_MEMBER_FIELDS) {
    const value = next[field];
    delete next[`${field}_hash`];
    if (isEncryptedFinanceValue(value)) {
      if (!secret) {
        delete next[field];
        continue;
      }
      try {
        next[field] = decryptFinanceValue(value, secret, groupId);
      } catch {
        delete next[field];
      }
    } else if (value !== undefined && value !== null && value !== '' && !secret) {
      delete next[field];
    }
  }
  delete next.financial_data_encrypted;
  return next;
}
