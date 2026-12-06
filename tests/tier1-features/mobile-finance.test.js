import { describe, it, expect } from 'vitest';
import {
  calculateMonthlyInterest,
  calculateAccruedInterestDue,
  splitRepayment,
  calculateLoanEligibility,
  calculateFundBalance,
  evaluateLoanEligibility,
  addMonthsToDate,
  generateRepaymentSchedule
} from '../../mobile/src/services/finance.js';

describe('Tier 1: Mobile Financial Accounting Engine', () => {
  it('T1.FM.01 - Standard 2% monthly interest calculation on active loan principal', () => {
    // Standard rural SHG 2% monthly rate on ₹5,000 principal
    const interest = calculateMonthlyInterest(5000, 2);
    expect(interest).toBe(100);
  });

  it('T1.FM.02 - Fractional interest rate calculation with integer rounding', () => {
    // 1.5% monthly on ₹3,500 = 52.5 -> Math.round -> 53
    const interest = calculateMonthlyInterest(3500, 1.5);
    expect(interest).toBe(53);
  });

  it('T1.FM.02a - Charges interest once per installment cycle and carries unpaid interest', () => {
    const loan = {
      principal: 1000,
      interest_rate: 2,
      disbursed_date: '2025-01-31'
    };
    expect(calculateAccruedInterestDue(loan, [], '2025-02-27')).toBe(0);
    expect(calculateAccruedInterestDue(loan, [], '2025-02-28')).toBe(20);
    expect(calculateAccruedInterestDue(loan, [
      { date: '2025-02-10', interest_paid: 5, principal_paid: 0 },
      { date: '2025-02-20', interest_paid: 5, principal_paid: 0 }
    ], '2025-02-28')).toBe(10);
    expect(calculateAccruedInterestDue(loan, [
      { date: '2025-02-28', interest_paid: 20, principal_paid: 100 }
    ], '2025-03-31')).toBe(18);
    expect(splitRepayment(50, 1000, 2, 10)).toMatchObject({
      interestPaid: 10,
      principalPaid: 40,
      remainingPrincipal: 960
    });
  });

  it('T1.FM.03 - Repayment waterfall split with principal reduction when payment exceeds interest', () => {
    // Payment ₹1,500 against ₹5,000 principal at 2% monthly interest (interest due: ₹100)
    const result = splitRepayment(1500, 5000, 2);
    expect(result).toEqual({
      interestPaid: 100,
      principalPaid: 1400,
      remainingPrincipal: 3600,
      excess: 0
    });
  });

  it('T1.FM.04 - Repayment waterfall split with partial interest coverage (zero principal reduction)', () => {
    // Payment ₹60 against ₹5,000 principal at 2% monthly (interest due: ₹100)
    // Partial payment covers only interest, 0 principal reduction
    const result = splitRepayment(60, 5000, 2);
    expect(result).toEqual({
      interestPaid: 60,
      principalPaid: 0,
      remainingPrincipal: 5000,
      excess: 0
    });
  });

  it('T1.FM.05 - Loan eligibility calculation using 3x member total savings multiplier', () => {
    // Member has saved ₹4,000; 3x multiplier permits up to ₹12,000 borrowing
    const eligibility = calculateLoanEligibility(4000, 3);
    expect(eligibility).toBe(12000);
  });

  it('T1.FM.06 - Fund balance calculation across positive cash flow components', () => {
    // Savings: ₹10,000, Repayments collected: ₹3,000, Loans disbursed: ₹5,000
    // Net fund balance = (10000 + 3000) - 5000 = ₹8,000
    const balance = calculateFundBalance(10000, 3000, 5000);
    expect(balance).toBe(8000);
  });

  it('T1.FM.07 - Enforces fractional savings multipliers and blocks overdue borrowers', () => {
    expect(calculateLoanEligibility(101, 0.5)).toBe(50);
    expect(evaluateLoanEligibility(1000, 3, true)).toMatchObject({
      isEligible: false,
      maxAmount: 0,
      reason: 'overdue_loan_exists'
    });
  });

  it('T1.FM.08 - Repayment schedule keeps month-end dates and conserves principal', () => {
    const schedule = generateRepaymentSchedule(1000, 0, 3, '2026-01-31');
    expect(schedule.map((installment) => installment.dueDate)).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30'
    ]);
    expect(schedule.reduce((sum, installment) => sum + installment.principalDue, 0)).toBe(1000);
    expect(schedule[schedule.length - 1].balanceAfter).toBe(0);
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28');
  });
});
