/**
 * Role helpers shared by the join screen and sync layer.
 *
 * Role IDs and passwords are intentionally not bundled with the app; each
 * President, Treasurer, and Sachiv enters their own credentials at login.
 */
export const PRIVILEGED_ROLES = ['president', 'treasurer', 'sachiv'];

export const ROLE_OPTIONS = [
  {
    role: 'president',
    label: 'President',
    nativeLabel: 'अध्यक्ष',
    description: 'Full financial access and CKYC review'
  },
  {
    role: 'treasurer',
    label: 'Treasurer',
    nativeLabel: 'कोषाध्यक्ष',
    description: 'Full financial access, savings and loans'
  },
  {
    role: 'sachiv',
    label: 'Sachiv',
    nativeLabel: 'सचिव',
    description: 'Full financial access and CKYC verification'
  },
  {
    role: 'member',
    label: 'Normal user',
    nativeLabel: 'सामान्य सदस्य',
    description: 'Attendance and personal details only'
  }
];

export function isPrivilegedRole(role) {
  return PRIVILEGED_ROLES.includes(String(role || '').toLowerCase());
}

export function normalizeRole(role) {
  const value = String(role || '').toLowerCase();
  if (value === 'leader') return 'president';
  if (value === 'normal' || value === 'user' || !value) return 'member';
  return PRIVILEGED_ROLES.includes(value) ? value : 'member';
}
