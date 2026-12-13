/**
 * Demo access credentials seeded by
 * `supabase_migrations/20261213_role_login_financial_encryption.sql`.
 *
 * The same values are mirrored in `mobile/src/constants/demoAccess.js` for the
 * Android build.
 */
export const DEMO_SHG = {
  shgCode: '123456',
  pin: '123456'
};

export const PRIVILEGED_ROLES = ['president', 'treasurer', 'sachiv'];

export const ROLE_OPTIONS = [
  {
    role: 'president',
    label: 'President',
    nativeLabel: 'अध्यक्ष',
    description: 'Full financial access and CKYC review',
    loginId: 'PRES-1001',
    password: 'President@2026'
  },
  {
    role: 'treasurer',
    label: 'Treasurer',
    nativeLabel: 'कोषाध्यक्ष',
    description: 'Full financial access, savings and loans',
    loginId: 'TREAS-1002',
    password: 'Treasurer@2026'
  },
  {
    role: 'sachiv',
    label: 'Sachiv',
    nativeLabel: 'सचिव',
    description: 'Full financial access and CKYC verification',
    loginId: 'SACHIV-1003',
    password: 'Sachiv@2026'
  },
  {
    role: 'member',
    label: 'Normal user',
    nativeLabel: 'सामान्य सदस्य',
    description: 'Attendance and personal details only',
    loginId: null,
    password: null
  }
];

export const DEMO_ROLE_CREDENTIALS = ROLE_OPTIONS.filter((option) => PRIVILEGED_ROLES.includes(option.role));

export function isPrivilegedRole(role) {
  return PRIVILEGED_ROLES.includes(String(role || '').toLowerCase());
}

export function normalizeRole(role) {
  const value = String(role || '').toLowerCase();
  if (value === 'leader') return 'president';
  if (value === 'normal' || value === 'user' || !value) return 'member';
  return PRIVILEGED_ROLES.includes(value) ? value : 'member';
}
