export function normalizeIndianPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return digits;
}

export function getTodayDateString() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateCkycForm(form) {
  const fields = [
    ['name', 100, 'ckyc.validation.name_length'],
    ['guardian_name', 100, 'ckyc.validation.guardian_length'],
    ['village', 100, 'ckyc.validation.village_length'],
    ['address', 250, 'ckyc.validation.address_length'],
    ['bank_name', 100, 'ckyc.validation.bank_length']
  ];

  for (const [field, maxLength, error] of fields) {
    if (String(form[field] || '').trim().length > maxLength) return error;
  }

  const phone = String(form.phone || '').trim();
  if (phone && !/^[6-9]\d{9}$/.test(normalizeIndianPhone(phone))) {
    return 'ckyc.validation.phone';
  }

  const dob = String(form.dob || '').trim();
  if (dob) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
    if (!match) return 'ckyc.validation.dob';
    const [, yearText, monthText, dayText] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day ||
      dob > getTodayDateString()
    ) return 'ckyc.validation.dob';
  }

  const aadhaar = String(form.aadhaar_number || '').trim();
  if (aadhaar && !/^[2-9]\d{11}$/.test(aadhaar)) return 'ckyc.validation.aadhaar';

  const pan = String(form.pan_number || '').trim().toUpperCase();
  if (!form.has_no_pan && pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) {
    return 'ckyc.validation.pan';
  }

  const accountNumber = String(form.account_number || '').trim();
  if (accountNumber && !/^\d{6,18}$/.test(accountNumber)) {
    return 'ckyc.validation.account';
  }

  const ifscCode = String(form.ifsc_code || '').trim().toUpperCase();
  if (ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
    return 'ckyc.validation.ifsc';
  }

  return null;
}
