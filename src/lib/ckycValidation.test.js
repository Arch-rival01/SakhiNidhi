import { describe, expect, it } from 'vitest';
import * as webValidation from './ckycValidation';
import * as mobileValidation from '../../mobile/src/services/ckycValidation';

const validators = [
  ['web', webValidation],
  ['mobile', mobileValidation]
];

const validForm = {
  name: 'Sita Hansda',
  guardianName: 'Birsa Hansda',
  guardian_name: 'Birsa Hansda',
  phone: '+91 98765 43210',
  dob: '1990-01-01',
  village: 'Sundarnagar',
  address: 'Ward 1',
  aadhaarNumber: '234567890123',
  aadhaar_number: '234567890123',
  panNumber: 'ABCDE1234F',
  pan_number: 'ABCDE1234F',
  bankName: 'State Bank of India',
  bank_name: 'State Bank of India',
  accountNumber: '123456789',
  account_number: '123456789',
  ifscCode: 'SBIN0001234',
  ifsc_code: 'SBIN0001234',
  hasNoPan: false,
  has_no_pan: false
};

describe.each(validators)('%s CKYC validation', (client, validation) => {
  it('accepts standard Indian CKYC contact and identity formats', () => {
    expect(validation.validateCkycForm(validForm)).toBeNull();
    expect(validation.normalizeIndianPhone('+91 98765 43210')).toBe('9876543210');
  });

  it('rejects invalid phone, Aadhaar, IFSC, PAN, account, and future dates', () => {
    const fields = client === 'web'
      ? { aadhaar: 'aadhaarNumber', pan: 'panNumber', account: 'accountNumber', ifsc: 'ifscCode' }
      : { aadhaar: 'aadhaar_number', pan: 'pan_number', account: 'account_number', ifsc: 'ifsc_code' };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowDate = [
      tomorrow.getFullYear(),
      String(tomorrow.getMonth() + 1).padStart(2, '0'),
      String(tomorrow.getDate()).padStart(2, '0')
    ].join('-');
    for (const [field, value, expected] of [
      ['phone', '98765432109', 'ckyc.validation.phone'],
      [fields.aadhaar, '12345678901', 'ckyc.validation.aadhaar'],
      [fields.ifsc, 'SBIN-INVALID', 'ckyc.validation.ifsc'],
      [fields.pan, 'ABCDE1234', 'ckyc.validation.pan'],
      [fields.account, '12345', 'ckyc.validation.account'],
      ['dob', '2025-02-30', 'ckyc.validation.dob'],
      ['dob', tomorrowDate, 'ckyc.validation.dob']
    ]) {
      expect(validation.validateCkycForm({ ...validForm, [field]: value })).toBe(expected);
    }
  });

  it('enforces text limits while allowing Form 60 when PAN is unavailable', () => {
    expect(validation.validateCkycForm({ ...validForm, name: 'S'.repeat(101) }))
      .toBe('ckyc.validation.name_length');
    expect(validation.validateCkycForm({ ...validForm, panNumber: '', pan_number: '', hasNoPan: true, has_no_pan: true }))
      .toBeNull();
  });
});
