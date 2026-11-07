/**
 * Financial Calculation Formulas for SakhiNidhi SHG
 * Identical logic shared between Web Dashboard and Mobile Application.
 */

export function calculateMonthlyInterest(principal, annualRatePercent = 2) {
  if (!principal || principal <= 0) return 0;
  // In rural SHG microfinance, rate is 2% monthly on reducing balance
  return Math.round((principal * annualRatePercent) / 100);
}

export function splitRepayment(repaymentAmount, currentPrincipal, monthlyRatePercent = 2) {
  const interestDue = calculateMonthlyInterest(currentPrincipal, monthlyRatePercent);
  if (repaymentAmount <= interestDue) {
    return {
      interestPaid: repaymentAmount,
      principalPaid: 0,
      remainingPrincipal: currentPrincipal
    };
  }
  const principalPaid = repaymentAmount - interestDue;
  const remainingPrincipal = Math.max(0, currentPrincipal - principalPaid);
  return {
    interestPaid: interestDue,
    principalPaid,
    remainingPrincipal
  };
}

export function calculateLoanEligibility(memberTotalSavings, maxMultiple = 3) {
  return Math.max(0, (memberTotalSavings || 0) * maxMultiple);
}

export function calculateFundBalance(savingsSum = 0, repaymentsSum = 0, loansDisbursedSum = 0) {
  return Math.max(0, (savingsSum + repaymentsSum) - loansDisbursedSum);
}

