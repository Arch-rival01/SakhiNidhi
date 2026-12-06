/**
 * Financial Calculation Formulas for SakhiNidhi SHG
 * Identical logic shared between Web Dashboard and Mobile Application.
 */

export function calculateMonthlyInterest(principal, annualRatePercent = 2) {
  const safePrincipal = Math.max(0, Number(principal) || 0);
  const safeRate = Math.max(0, Number(annualRatePercent) || 0);
  if (safePrincipal <= 0 || safeRate <= 0) return 0;
  // In rural SHG microfinance, rate is 2% monthly on reducing balance
  return Math.round((safePrincipal * safeRate) / 100);
}

export function calculateAccruedInterestDue(loan, repayments = [], asOfDate = new Date()) {
  const principal = Math.max(0, Number(loan?.principal) || 0);
  const rate = Math.max(0, Number(loan?.interest_rate ?? loan?.interestRate ?? 2) || 0);
  const disbursedDate = loan?.disbursed_date ?? loan?.disbursedDate;
  const dateKey = (value) => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  };
  const start = dateKey(disbursedDate);
  const asOf = dateKey(asOfDate);
  if (!start || !asOf || principal <= 0 || rate <= 0) return 0;

  const validRepayments = (repayments || [])
    .filter((repayment) => repayment && !repayment.reversed && !repayment.is_reversed)
    .map((repayment) => ({
      date: dateKey(repayment.date),
      principalPaid: Math.max(0, Number(repayment.principal_paid ?? repayment.principalPaid) || 0),
      interestPaid: Math.max(0, Number(repayment.interest_paid ?? repayment.interestPaid) || 0)
    }))
    .filter((repayment) => repayment.date && repayment.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));

  let accruedInterest = 0;
  let principalRepaid = 0;
  let repaymentIndex = 0;
  let month = 1;
  let dueDate = addMonthsToDate(start, month);
  while (dueDate && dueDate <= asOf && month <= 1200) {
    const outstandingAtPeriodStart = Math.max(0, principal - principalRepaid);
    accruedInterest += calculateMonthlyInterest(outstandingAtPeriodStart, rate);
    while (repaymentIndex < validRepayments.length && validRepayments[repaymentIndex].date <= dueDate) {
      principalRepaid += validRepayments[repaymentIndex].principalPaid;
      repaymentIndex += 1;
    }
    month += 1;
    dueDate = addMonthsToDate(start, month);
  }

  const interestAlreadyPaid = validRepayments.reduce((sum, repayment) => sum + repayment.interestPaid, 0);
  return Math.max(0, accruedInterest - interestAlreadyPaid);
}

export function splitRepayment(repaymentAmount, currentPrincipal, monthlyRatePercent = 2, interestDueOverride) {
  const principal = Math.max(0, Number(currentPrincipal) || 0);
  const rem = Math.max(0, Number(repaymentAmount) || 0);
  const override = Number(interestDueOverride);
  const interestDue = Number.isFinite(override)
    ? Math.max(0, override)
    : calculateMonthlyInterest(principal, monthlyRatePercent);

  if (rem <= 0) {
    return {
      interestPaid: 0,
      principalPaid: 0,
      remainingPrincipal: principal,
      excess: 0
    };
  }

  const interestPaid = Math.min(rem, interestDue);
  const availableForPrincipal = rem - interestPaid;
  const principalPaid = Math.min(principal, availableForPrincipal);
  const remainingPrincipal = Math.max(0, principal - principalPaid);
  const excess = Math.max(0, availableForPrincipal - principalPaid);

  return {
    interestPaid,
    principalPaid,
    remainingPrincipal,
    excess
  };
}

export function calculateLoanEligibility(memberTotalSavings, maxMultiple = 3) {
  const safeSavings = Math.max(0, Number(memberTotalSavings) || 0);
  const parsedMultiple = Number(maxMultiple);
  const safeMultiple = Number.isFinite(parsedMultiple) ? Math.max(0, parsedMultiple) : 3;
  return Math.floor(Math.max(0, safeSavings * safeMultiple));
}

export function evaluateLoanEligibility(memberTotalSavings, maxMultiple = 3, hasActiveOverdueLoan = false) {
  if (hasActiveOverdueLoan) {
    return {
      isEligible: false,
      maxAmount: 0,
      reason: 'overdue_loan_exists'
    };
  }
  const safeSavings = Math.max(0, Number(memberTotalSavings) || 0);
  const maxAmount = calculateLoanEligibility(safeSavings, maxMultiple);
  if (safeSavings <= 0 || maxAmount <= 0) {
    return {
      isEligible: false,
      maxAmount: 0,
      reason: 'zero_savings'
    };
  }
  return {
    isEligible: true,
    maxAmount,
    reason: 'eligible'
  };
}

export function addMonthsToDate(value, months) {
  const dateParts = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = value instanceof Date ? value : new Date(value);
  if (!dateParts && Number.isNaN(date.getTime())) return null;

  const year = dateParts ? Number(dateParts[1]) : date.getFullYear();
  const month = dateParts ? Number(dateParts[2]) - 1 : date.getMonth();
  const day = dateParts ? Number(dateParts[3]) : date.getDate();

  const targetMonth = new Date(
    year,
    month + Math.max(0, Number(months) || 0),
    1
  );
  const lastDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
  targetMonth.setDate(Math.min(day, lastDay));

  const yyyy = targetMonth.getFullYear();
  const mm = String(targetMonth.getMonth() + 1).padStart(2, '0');
  const dd = String(targetMonth.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function generateRepaymentSchedule(principal, monthlyRatePercent = 2, tenureMonths = 4, startDate = new Date()) {
  const amount = Math.max(0, Number(principal) || 0);
  const parsedRate = Number(monthlyRatePercent);
  const rate = Number.isFinite(parsedRate) ? Math.max(0, parsedRate) : 2;
  const months = Math.max(1, Math.round(Number(tenureMonths) || 1));
  const regularPrincipal = Math.round(amount / months);
  let remaining = amount;

  return Array.from({ length: months }, (_, index) => {
    const principalDue = index === months - 1
      ? remaining
      : Math.min(remaining, regularPrincipal);
    const interestDue = Math.round(remaining * (rate / 100));
    remaining = Math.max(0, remaining - principalDue);
    return {
      monthNumber: index + 1,
      dueDate: addMonthsToDate(startDate, index + 1),
      principalDue,
      interestDue,
      totalDue: principalDue + interestDue,
      balanceAfter: remaining
    };
  });
}

export function calculateEmi(remainingPrincipal, monthlyRatePercent = 2, tenureMonths = 4) {
  const rem = Math.max(0, Number(remainingPrincipal) || 0);
  const months = Math.max(1, Math.round(Number(tenureMonths) || 1));
  if (rem <= 0) {
    return {
      principalInstallment: 0,
      interestDue: 0,
      totalEmi: 0
    };
  }
  const interestDue = calculateMonthlyInterest(rem, monthlyRatePercent);
  const principalInstallment = Math.min(rem, Math.ceil(rem / months));
  return {
    principalInstallment,
    interestDue,
    totalEmi: principalInstallment + interestDue
  };
}

export function calculateFundBalance(savingsSum = 0, repaymentsSum = 0, loansDisbursedSum = 0) {
  const safeSavings = Math.max(0, Number(savingsSum) || 0);
  const safeRepayments = Math.max(0, Number(repaymentsSum) || 0);
  const safeLoans = Math.max(0, Number(loansDisbursedSum) || 0);
  return Math.max(0, (safeSavings + safeRepayments) - safeLoans);
}
