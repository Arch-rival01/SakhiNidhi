import { describe, it, expect } from 'vitest';
import {
  encryptFinanceValue as webEncrypt,
  decryptFinanceValue as webDecrypt,
  protectMemberPayload as webProtect,
  unprotectMemberPayload as webUnprotect,
  hashFinanceValue as webHash
} from '../../src/lib/financeCrypto.js';
import {
  encryptFinanceValue as mobileEncrypt,
  decryptFinanceValue as mobileDecrypt,
  protectMemberPayload as mobileProtect,
  unprotectMemberPayload as mobileUnprotect,
  hashFinanceValue as mobileHash
} from '../../mobile/src/services/financeCrypto.js';

const FINANCIAL_KEY = '34cd01b5d0348fdd538b4989d026a158b1199bd7d5e4df287ad7dd2da4ba7789';
const GROUP_ID = 1;

const memberPayload = {
  name: 'Sita Hansda',
  phone: '+919835123401',
  address: 'Ward 1, Sundarnagar',
  pincode: '831001',
  aadhaar_number: '984523126789',
  pan_number: 'BHKPH1234A',
  account_number: '30491827361',
  ckyc_number: 'CKYC-JH-2026-1001',
  bank_name: 'Jharkhand Rajya Gramin Bank',
  ifsc_code: 'JHAR0001234',
  photo_doc: 'data:image/png;base64,PHOTO'
};

describe('Financial data encryption', () => {
  it('encrypts on the web and decrypts on mobile (and vice versa)', async () => {
    const webCiphertext = await webEncrypt('984523126789', FINANCIAL_KEY, GROUP_ID);
    expect(await mobileDecrypt(webCiphertext, FINANCIAL_KEY, GROUP_ID)).toBe('984523126789');

    const mobileCiphertext = mobileEncrypt('984523126789', FINANCIAL_KEY, GROUP_ID);
    expect(await webDecrypt(mobileCiphertext, FINANCIAL_KEY, GROUP_ID)).toBe('984523126789');
  });

  it('keeps non-financial fields plaintext but replaces financial fields with ciphertext', async () => {
    const protectedPayload = await webProtect(memberPayload, FINANCIAL_KEY, GROUP_ID);
    expect(protectedPayload.name).toBe('Sita Hansda');
    expect(protectedPayload.phone).toBe('+919835123401');
    expect(protectedPayload.address).toBe('Ward 1, Sundarnagar');
    expect(protectedPayload.pincode).toBe('831001');
    expect(protectedPayload.aadhaar_number.startsWith('enc:v1:')).toBe(true);
    expect(protectedPayload.account_number.startsWith('enc:v1:')).toBe(true);
    expect(protectedPayload.aadhaar_number_hash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(protectedPayload.financial_data_encrypted).toBe(true);
  });

  it('strips financial fields for devices without a financial key', async () => {
    const protectedPayload = await mobileProtect(memberPayload, null, GROUP_ID);
    expect(protectedPayload.name).toBe('Sita Hansda');
    expect(protectedPayload.aadhaar_number).toBeUndefined();
    expect(protectedPayload.account_number).toBeUndefined();
    expect(protectedPayload.photo_doc).toBeUndefined();
    expect(protectedPayload.financial_data_encrypted).toBeUndefined();

    const authorized = await webProtect(memberPayload, FINANCIAL_KEY, GROUP_ID);
    const redacted = await mobileUnprotect(authorized, null, GROUP_ID);
    expect(redacted.name).toBe('Sita Hansda');
    expect(redacted.aadhaar_number).toBeUndefined();
    expect(redacted.account_number).toBeUndefined();
    expect(redacted.photo_doc).toBeUndefined();
  });

  it('restores the exact financial values for authorized roles', async () => {
    const protectedPayload = await mobileProtect(memberPayload, FINANCIAL_KEY, GROUP_ID);
    const restored = await webUnprotect(protectedPayload, FINANCIAL_KEY, GROUP_ID);
    expect(restored.aadhaar_number).toBe(memberPayload.aadhaar_number);
    expect(restored.pan_number).toBe(memberPayload.pan_number);
    expect(restored.account_number).toBe(memberPayload.account_number);
    expect(restored.ckyc_number).toBe(memberPayload.ckyc_number);
    expect(restored.bank_name).toBe(memberPayload.bank_name);
    expect(restored.ifsc_code).toBe(memberPayload.ifsc_code);
    expect(restored.photo_doc).toBe(memberPayload.photo_doc);
  });

  it('produces the same keyed SHA-256 digest on web and mobile', async () => {
    const webDigest = await webHash(' 9845 2312 6789 ', FINANCIAL_KEY, GROUP_ID);
    const mobileDigest = mobileHash('984523126789', FINANCIAL_KEY, GROUP_ID);
    expect(webDigest).toBe(mobileDigest);
  });
}, 30000);
