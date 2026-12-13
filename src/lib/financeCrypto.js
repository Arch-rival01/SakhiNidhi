/**
 * Web encryption helpers for SHG financial data.
 *
 * Sensitive member fields (CKYC/Aadhaar/PAN/bank account numbers and document
 * blobs) are encrypted with AES-256-CBC before they leave the device. A
 * deterministic keyed SHA-256 digest is stored alongside so the main database
 * keeps only hashed/ciphertext values and never plaintext financial data.
 *
 * The financial key is issued by the `join-group` Edge Function only to the
 * President, Treasurer, and Sachiv roles, so normal members can never decrypt
 * the records they pull from the cloud.
 *
 * The mobile client (`mobile/src/services/financeCrypto.js`) uses the exact
 * same PBKDF2/AES-CBC parameters via crypto-js, so ciphertexts are portable
 * between web, Android, and iOS.
 */

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const derivedKeyCache = new Map();

export const FINANCE_ENC_PREFIX = 'enc:v1:';
export const FINANCE_HASH_PREFIX = 'sha256:';
const PBKDF2_ITERATIONS = 100000;
const SALT_PREFIX = 'sakhinidhi:financial-key:v1:';
const HASH_PREFIX = 'sakhinidhi:financial-hash:v1:';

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

function getCrypto() {
  const value = globalThis.crypto;
  if (!value?.subtle || typeof value.getRandomValues !== 'function') {
    throw new Error('Secure encryption is unavailable on this device.');
  }
  return value;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function deriveAesKey(secret, groupId) {
  const cacheKey = `${groupId || 1}:${secret}`;
  if (derivedKeyCache.has(cacheKey)) return derivedKeyCache.get(cacheKey);
  const crypto = getCrypto();
  const material = await crypto.subtle.importKey(
    'raw',
    ENCODER.encode(String(secret)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const keyPromise = crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: ENCODER.encode(`${SALT_PREFIX}${groupId || 1}`),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    material,
    { name: 'AES-CBC', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  derivedKeyCache.set(cacheKey, keyPromise);
  return keyPromise;
}

export function isEncryptedFinanceValue(value) {
  return typeof value === 'string' && value.startsWith(FINANCE_ENC_PREFIX);
}

export async function encryptFinanceValue(plaintext, secret, groupId) {
  if (!secret) {
    throw new Error('A financial access key is required to encrypt SHG data.');
  }
  const crypto = getCrypto();
  const key = await deriveAesKey(secret, groupId);
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv },
    key,
    ENCODER.encode(String(plaintext))
  );
  return `${FINANCE_ENC_PREFIX}${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(encrypted))}`;
}

export async function decryptFinanceValue(payload, secret, groupId) {
  if (!isEncryptedFinanceValue(payload)) return payload;
  if (!secret) {
    throw new Error('A financial access key is required to read SHG data.');
  }
  const crypto = getCrypto();
  const body = payload.slice(FINANCE_ENC_PREFIX.length);
  const separator = body.indexOf('.');
  if (separator <= 0) throw new Error('Encrypted SHG data is malformed.');
  const iv = base64ToBytes(body.slice(0, separator));
  const ciphertext = base64ToBytes(body.slice(separator + 1));
  const key = await deriveAesKey(secret, groupId);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv },
    key,
    ciphertext
  );
  return DECODER.decode(decrypted);
}

export function normalizeFinanceValue(value) {
  return String(value ?? '').replace(/\s+/g, '').trim().toUpperCase();
}

export async function hashFinanceValue(value, secret, groupId) {
  const crypto = getCrypto();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    ENCODER.encode(`${HASH_PREFIX}${secret}:${groupId || 1}:${normalizeFinanceValue(value)}`)
  );
  return `${FINANCE_HASH_PREFIX}${toHex(new Uint8Array(digest))}`;
}

/**
 * Replace every plaintext financial field with a portable ciphertext envelope
 * plus a keyed hash. When no financial key is available the fields are removed
 * entirely, which guarantees a normal member can never upload plaintext.
 */
export async function protectMemberPayload(payload, secret, groupId) {
  const next = { ...payload };
  for (const field of FINANCIAL_MEMBER_FIELDS) {
    const value = next[field];
    delete next[field];
    delete next[`${field}_hash`];
    if (value === undefined || value === null || value === '') continue;
    if (!secret) continue;
    next[field] = await encryptFinanceValue(String(value), secret, groupId);
    if (FINANCIAL_HASH_FIELDS.includes(field)) {
      next[`${field}_hash`] = await hashFinanceValue(value, secret, groupId);
    }
  }
  if (secret) next.financial_data_encrypted = true;
  return next;
}

/**
 * Decrypt a member payload pulled from the main database. Without an authorized
 * financial key the sensitive fields are stripped so member devices never store
 * ciphertext or legacy plaintext locally.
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
        next[field] = await decryptFinanceValue(value, secret, groupId);
      } catch {
        delete next[field];
      }
    } else if (value !== undefined && value !== null && value !== '' && !secret) {
      // Legacy plaintext record: never keep it on an unauthorized device.
      delete next[field];
    }
  }
  delete next.financial_data_encrypted;
  return next;
}
