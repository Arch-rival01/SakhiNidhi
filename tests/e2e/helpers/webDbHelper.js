import { db } from '../../../src/lib/db.js';
import { calculateFundBalance } from '../../../src/lib/finance.js';

const ALL_TABLES = [
  'groups',
  'members',
  'meetings',
  'attendance',
  'savings',
  'loans',
  'repayments',
  'fines',
  'audit_log',
  'sync_queue'
];

export async function resetWebDb() {
  for (const tableName of ALL_TABLES) {
    if (db[tableName]) {
      await db[tableName].clear();
    }
  }
}

export async function seedWebGroup({
  name = 'सखी मंडल टेस्ट',
  village = 'सुंदरनगर, पूर्वी सिंहभूम',
  meetingDay = 'Thursday',
  weeklySaving = 100,
  interestRate = 2,
  lateFine = 10,
  maxLoanMultiple = 3,
  members = [
    { name: 'सीता सोरेन', role: 'leader', phone: '+919876543210', avatarColor: '#165A3E', ckycStatus: 'verified' },
    { name: 'पार्वती मुर्मू', role: 'secretary', phone: '+919876543211', avatarColor: '#E8892B', ckycStatus: 'verified' },
    { name: 'सुनीता हांसदा', role: 'treasurer', phone: '+919876543212', avatarColor: '#2563EB', ckycStatus: 'pending' },
    { name: 'मालोती टुडू', role: 'member', phone: '+919876543213', avatarColor: '#059669', ckycStatus: 'pending' }
  ],
  savings = [],
  loans = [],
  repayments = [],
  fines = []
} = {}) {
  const nowIso = new Date().toISOString();
  const groupId = await db.groups.add({
    name,
    village,
    meetingDay,
    weeklySaving,
    interestRate,
    lateFine,
    maxLoanMultiple,
    createdAt: nowIso,
    synced: false
  });

  const memberIds = [];
  for (const m of members) {
    const id = await db.members.add({
      groupId,
      name: m.name,
      guardianName: m.guardianName || null,
      phone: m.phone || '+919800000000',
      role: m.role || 'member',
      avatarColor: m.avatarColor || '#165A3E',
      dob: m.dob || null,
      address: m.address || null,
      village: m.village || village,
      aadhaarNumber: m.aadhaarNumber || null,
      panNumber: m.panNumber || null,
      hasNoPan: Boolean(m.hasNoPan),
      bankName: m.bankName || null,
      accountNumber: m.accountNumber || null,
      ifscCode: m.ifscCode || null,
      photoDoc: m.photoDoc || null,
      aadhaarDoc: m.aadhaarDoc || null,
      panDoc: m.panDoc || null,
      signatureDoc: m.signatureDoc || null,
      bankPassbookDoc: m.bankPassbookDoc || null,
      isSachivVerified: Boolean(m.isSachivVerified),
      ckycNumber: m.ckycNumber || null,
      ckycStatus: m.ckycStatus || 'pending',
      verifiedBy: m.verifiedBy || null,
      verifiedAt: m.verifiedAt || null,
      active: m.active !== undefined ? m.active : true,
      joinedDate: m.joinedDate || nowIso,
      synced: false
    });
    memberIds.push(id);
  }

  let defaultMeetingId = null;
  if (savings.some((s) => !s.meetingId) || repayments.some((r) => !r.meetingId)) {
    defaultMeetingId = await db.meetings.add({
      groupId,
      meetingNumber: 1,
      meetingDate: nowIso.slice(0, 10),
      totalAttendance: memberIds.length,
      totalSavings: 0,
      totalRepayments: 0,
      locked: true,
      synced: false
    });
  }

  const savingIds = [];
  for (const s of savings) {
    const resolvedMemberId =
      s.memberId !== undefined
        ? s.memberId
        : memberIds[s.memberIndex ?? 0];
    const id = await db.savings.add({
      groupId,
      meetingId: s.meetingId ?? defaultMeetingId,
      memberId: resolvedMemberId,
      amount: Number(s.amount) || 0,
      date: s.date || nowIso.slice(0, 10),
      reversed: Boolean(s.reversed),
      synced: false
    });
    savingIds.push(id);
  }

  const loanIds = [];
  for (const l of loans) {
    const resolvedMemberId =
      l.memberId !== undefined
        ? l.memberId
        : memberIds[l.memberIndex ?? 0];
    const disbursedDate = l.disbursedDate || l.issuedDate || nowIso.slice(0, 10);
    const id = await db.loans.add({
      groupId,
      memberId: resolvedMemberId,
      principal: Number(l.principal) || 0,
      interestRate: l.interestRate ?? interestRate,
      tenureMonths: l.tenureMonths ?? 4,
      purpose: l.purpose || 'other',
      disbursedDate,
      issuedDate: l.issuedDate || disbursedDate,
      dueDate: l.dueDate || null,
      status: l.status || 'active',
      synced: false
    });
    loanIds.push(id);
  }

  const repaymentIds = [];
  for (const r of repayments) {
    const resolvedLoanId =
      r.loanId !== undefined
        ? r.loanId
        : loanIds[r.loanIndex ?? 0];
    const resolvedMemberId =
      r.memberId !== undefined
        ? r.memberId
        : memberIds[r.memberIndex ?? 0];
    const id = await db.repayments.add({
      loanId: resolvedLoanId,
      memberId: resolvedMemberId,
      meetingId: r.meetingId ?? defaultMeetingId,
      amount: Number(r.amount) || ((Number(r.principalPaid) || 0) + (Number(r.interestPaid) || 0) + (Number(r.finePaid) || 0)),
      principalPaid: Number(r.principalPaid) || 0,
      interestPaid: Number(r.interestPaid) || 0,
      finePaid: Number(r.finePaid) || 0,
      date: r.date || nowIso.slice(0, 10),
      reversed: Boolean(r.reversed),
      synced: false
    });
    repaymentIds.push(id);
  }

  for (const f of fines) {
    await db.fines.add({
      meetingId: f.meetingId ?? defaultMeetingId,
      memberId: f.memberId ?? memberIds[f.memberIndex ?? 0],
      amount: Number(f.amount) || 0,
      date: f.date || nowIso.slice(0, 10),
      synced: false
    });
  }

  return {
    groupId,
    group: await db.groups.get(groupId),
    memberIds,
    members: await db.members.where('groupId').equals(groupId).toArray(),
    loanIds,
    loans: await db.loans.where('groupId').equals(groupId).toArray(),
    savingIds,
    repaymentIds
  };
}

export const seedGroupWithMembers = seedWebGroup;

export async function getWebFundSummary(groupId) {
  const [groupMembers, groupMeetings, groupLoans, allSavings, allRepayments, allFines] = await Promise.all([
    db.members.where('groupId').equals(groupId).toArray(),
    db.meetings.where('groupId').equals(groupId).toArray(),
    db.loans.where('groupId').equals(groupId).toArray(),
    db.savings.toArray(),
    db.repayments.toArray(),
    db.fines.toArray()
  ]);

  const memberIds = new Set(groupMembers.map((m) => m.id));
  const meetingIds = new Set(groupMeetings.map((m) => m.id));
  const loanIds = new Set(groupLoans.map((l) => l.id));

  const savings = allSavings.filter(
    (s) => s.groupId === groupId || memberIds.has(s.memberId) || meetingIds.has(s.meetingId)
  );
  const repayments = allRepayments.filter(
    (r) => loanIds.has(r.loanId) || memberIds.has(r.memberId) || meetingIds.has(r.meetingId)
  );
  const fines = allFines.filter(
    (f) => memberIds.has(f.memberId) || meetingIds.has(f.meetingId)
  );

  const calc = calculateFundBalance({ savings, repayments, loans: groupLoans, fines });
  const repaymentsSum = repayments
    .filter((r) => !r.reversed)
    .reduce(
      (sum, r) =>
        sum +
        (Number(r.principalPaid) || 0) +
        (Number(r.interestPaid) || 0) +
        (Number(r.finePaid) || 0),
      0
    );

  const enrichedLoans = groupLoans.map((loan) => {
    const loanReps = repayments.filter((r) => r.loanId === loan.id && !r.reversed);
    const principalPaid = loanReps.reduce((sum, r) => sum + (Number(r.principalPaid) || 0), 0);
    const interestPaid = loanReps.reduce((sum, r) => sum + (Number(r.interestPaid) || 0), 0);
    return {
      ...loan,
      principalPaid,
      interestPaid,
      remainingPrincipal: Math.max(0, (Number(loan.principal) || 0) - principalPaid)
    };
  });

  return {
    savingsSum: calc.totalSavings,
    repaymentsSum: Math.round(repaymentsSum),
    totalDisbursed: calc.totalDisbursed,
    totalPrincipalRepaid: calc.totalPrincipalRepaid,
    totalInterest: calc.totalInterest,
    totalFines: calc.totalFines,
    loansOutstanding: calc.loansOutstanding,
    fundBalance: calc.fundBalance,
    loans: enrichedLoans
  };
}
