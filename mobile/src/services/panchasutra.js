/**
 * SakhiNidhi Panchasutra Compliance Engine (NRLM / NABARD 5 Pillars)
 * Evaluates SHG & member readiness across:
 *   1. Regular Meetings
 *   2. Regular Savings
 *   3. Internal Lending
 *   4. Regular Repayments
 *   5. Up-to-date Books
 */

export function calculatePanchasutraCompliance({
  members = [],
  meetings = [],
  attendance = [],
  savings = [],
  loans = [],
  repayments = [],
  isMember = false
} = {}) {
  const memberCount = Math.max(1, members.length);
  const meetingCount = meetings.length;
  const validSavings = savings.filter((s) => !s.reversed);
  const validRepayments = repayments.filter((r) => !r.reversed);
  const activeOrPaidLoans = loans.filter((l) => l.status !== 'cancelled');
  const overdueLoans = loans.filter((l) => l.status === 'overdue');

  // 1. Regular Meetings (>= 1 meeting and >= 70% attendance)
  const presentCount = attendance.filter((a) => (a.status || 'present') === 'present').length;
  const attendancePct = attendance.length > 0
    ? Math.round((presentCount / attendance.length) * 100)
    : (meetingCount > 0 ? 100 : 0);
  const meetingsPassed = meetingCount >= 1 && attendancePct >= 70;

  // 2. Regular Savings (>= 70% expected weekly deposits)
  const expectedDeposits = isMember ? Math.max(1, meetingCount) : Math.max(1, meetingCount * memberCount);
  const savingsPct = meetingCount > 0
    ? Math.min(100, Math.round((validSavings.length / expectedDeposits) * 100))
    : (validSavings.length > 0 ? 100 : 0);
  const totalSavingsAmount = validSavings.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const savingsPassed = validSavings.length > 0 && savingsPct >= 70;

  // 3. Internal Lending (at least 1 active/closed internal loan)
  const lendingPassed = activeOrPaidLoans.length >= 1;

  // 4. Regular Repayments (0 overdue loans when loans exist)
  const repaymentsPassed = activeOrPaidLoans.length > 0 && overdueLoans.length === 0;

  // 5. Up-to-date Books (>= 80% meetings locked)
  const lockedCount = meetings.filter((m) => m.locked || m.status === 'locked').length;
  const lockedPct = meetingCount > 0 ? Math.round((lockedCount / meetingCount) * 100) : 0;
  const booksPassed = meetingCount > 0 && lockedPct >= 80;

  const pillars = [
    {
      id: 'regular_meetings',
      passed: meetingsPassed,
      metric: meetingCount > 0 ? `${attendancePct}% (${meetingCount})` : '0'
    },
    {
      id: 'regular_savings',
      passed: savingsPassed,
      metric: `₹${totalSavingsAmount.toLocaleString('en-IN')} (${savingsPct}%)`
    },
    {
      id: 'internal_lending',
      passed: lendingPassed,
      metric: `${activeOrPaidLoans.length}`
    },
    {
      id: 'regular_repayments',
      passed: repaymentsPassed,
      metric: overdueLoans.length > 0
        ? `${overdueLoans.length} overdue`
        : `${validRepayments.length} paid`
    },
    {
      id: 'up_to_date_books',
      passed: booksPassed,
      metric: meetingCount > 0 ? `${lockedCount}/${meetingCount}` : '0/0'
    }
  ];

  const passedCount = pillars.filter((p) => p.passed).length;
  const isReady = passedCount >= 4 && overdueLoans.length === 0;

  return {
    passedCount,
    totalPillars: 5,
    readinessStatus: isReady ? 'ready' : 'attention',
    isReady,
    pillars
  };
}
