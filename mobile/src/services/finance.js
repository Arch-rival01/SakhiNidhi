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

export function splitRepayment(repaymentAmount, currentPrincipal, monthlyRatePercent = 2) {
  const principal = Math.max(0, Number(currentPrincipal) || 0);
  const rem = Math.max(0, Number(repaymentAmount) || 0);
  const interestDue = calculateMonthlyInterest(principal, monthlyRatePercent);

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
  const safeMultiple = Math.max(0, Number(maxMultiple) || 0);
  return Math.max(0, safeSavings * safeMultiple);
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
