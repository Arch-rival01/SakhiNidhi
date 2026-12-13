/**
 * Personal credit score for a normal member. It deliberately reuses the group
 * formula over a one-person slice so the score is derived only from that
 * member's own attendance, savings, and repayment behaviour.
 */
export function calculateMemberCreditScore({
  member,
  meetings = [],
  attendance = [],
  savings = [],
  loans = []
} = {}) {
  if (!member) return calculateGroupCreditScore();
  const memberAttendance = attendance.filter(
    (entry) => Number(entry.member_id) === Number(member.id)
  );
  const memberSavings = savings.filter(
    (entry) => Number(entry.member_id) === Number(member.id)
  );
  const memberLoans = loans.filter(
    (loan) => Number(loan.member_id) === Number(member.id)
  );
  const meetingIds = new Set([
    ...memberAttendance.map((entry) => Number(entry.meeting_id)),
    ...memberSavings.map((entry) => Number(entry.meeting_id))
  ].filter((id) => Number.isFinite(id) && id > 0));
  return calculateGroupCreditScore({
    members: [member],
    meetings: meetings.filter((meeting) => meetingIds.has(Number(meeting.id))),
    attendance: memberAttendance,
    savings: memberSavings,
    loans: memberLoans
  });
}

export function calculateGroupCreditScore({
  members = [],
  meetings = [],
  attendance = [],
  savings = [],
  loans = []
} = {}) {
  const memberCount = Math.max(1, members.length);
  const meetingCount = meetings.length;
  const validSavings = savings.filter((saving) => !saving.reversed);
  const activeOrPaidLoans = loans.filter((loan) => loan.status !== 'cancelled');
  const overdueLoans = loans.filter((loan) => loan.status === 'overdue');
  const hasCreditHistory = meetingCount > 0 || attendance.length > 0 ||
    validSavings.length > 0 || activeOrPaidLoans.length > 0;

  const savingsRegularity = meetingCount > 0
    ? Math.round(Math.min(1, validSavings.length / (meetingCount * memberCount)) * 25)
    : 20;
  const overdueRatio = activeOrPaidLoans.length > 0
    ? overdueLoans.length / activeOrPaidLoans.length
    : 0;
  const repaymentDiscipline = activeOrPaidLoans.length > 0
    ? Math.max(5, Math.round(30 * (1 - overdueRatio * 1.5)))
    : 25;
  const attendanceScore = meetingCount > 0 && attendance.length > 0
    ? Math.round((attendance.filter((entry) => entry.status === 'present').length / attendance.length) * 15)
    : 12;

  let recordConsistency = 10;
  if (meetingCount > 0) {
    if (meetings.filter((meeting) => meeting.locked).length < meetingCount * 0.7) recordConsistency -= 3;
    if (savings.filter((saving) => saving.reversed).length > 5) recordConsistency -= 2;
  }
  recordConsistency = Math.max(2, recordConsistency);

  const savingsTotal = validSavings.reduce((sum, saving) => sum + (Number(saving.amount) || 0), 0);
  const fundGrowth = savingsTotal > 15000 ? 10 : savingsTotal > 8000 ? 9 : savingsTotal > 3000 ? 7 : 6;
  const overdueCount = overdueLoans.length;
  const loanUtilisation = overdueCount === 0 && activeOrPaidLoans.length >= 2
    ? 10
    : overdueCount === 1 ? 6 : overdueCount > 1 ? 4 : 8;

  const calculatedScore = Math.min(100, Math.max(0,
    savingsRegularity + repaymentDiscipline + attendanceScore +
    recordConsistency + fundGrowth + loanUtilisation
  ));
  const totalScore = hasCreditHistory ? calculatedScore : 0;

  let band = hasCreditHistory ? 'Fair' : 'Insufficient data';
  let bandColor = hasCreditHistory ? '#F59E0B' : '#64748B';
  if (totalScore >= 80) {
    band = 'Excellent';
    bandColor = '#1B6B4A';
  } else if (totalScore >= 60) {
    band = 'Good';
    bandColor = '#10B981';
  } else if (totalScore < 40 && hasCreditHistory) {
    band = 'Weak';
    bandColor = '#EF4444';
  }

  return {
    totalScore,
    hasCreditHistory,
    band,
    bandColor,
    breakdown: {
      savingsRegularity: { score: hasCreditHistory ? savingsRegularity : 0, max: 25, label: 'Savings regularity', labelKey: 'score.savings_regularity' },
      repaymentDiscipline: { score: hasCreditHistory ? repaymentDiscipline : 0, max: 30, label: 'Repayment discipline', labelKey: 'score.repayment_discipline' },
      attendance: { score: hasCreditHistory ? attendanceScore : 0, max: 15, label: 'Meeting attendance', labelKey: 'score.attendance' },
      recordConsistency: { score: hasCreditHistory ? recordConsistency : 0, max: 10, label: 'Record consistency', labelKey: 'score.record_consistency' },
      fundGrowth: { score: hasCreditHistory ? fundGrowth : 0, max: 10, label: 'Savings growth', labelKey: 'score.fund_growth' },
      loanUtilisation: { score: hasCreditHistory ? loanUtilisation : 0, max: 10, label: 'Loan utilisation', labelKey: 'score.loan_utilisation' }
    }
  };
}
