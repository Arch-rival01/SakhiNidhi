import { describe, it, expect } from 'vitest';
import { calculateGroupCreditScore as calculateWebScore } from '../../src/lib/score.js';
import { calculateGroupCreditScore as calculateMobileScore } from '../../mobile/src/services/score.js';

describe('SHG credit-health estimate parity', () => {
  it('uses the same current group records for web and mobile score calculations', () => {
    const records = {
      members: [{ id: 1 }, { id: 2 }],
      meetings: [{ id: 1, locked: true }, { id: 2, locked: false }],
      attendance: [
        { memberId: 1, meetingId: 1, status: 'present' },
        { memberId: 2, meetingId: 1, status: 'absent' }
      ],
      savings: [{ amount: 100 }, { amount: 200 }, { amount: 50, reversed: true }],
      loans: [{ id: 1, status: 'active' }, { id: 2, status: 'overdue' }]
    };

    const webResult = calculateWebScore(records);
    const mobileResult = calculateMobileScore(records);

    expect(mobileResult.totalScore).toBe(webResult.totalScore);
    expect(mobileResult.band).toBe(webResult.band);
    expect(Object.keys(mobileResult.breakdown)).toEqual(Object.keys(webResult.breakdown));
    for (const key of Object.keys(webResult.breakdown)) {
      expect(mobileResult.breakdown[key].score).toBe(webResult.breakdown[key].score);
    }
  });

  it('does not present a synthetic score when a group has no credit history', () => {
    const result = calculateWebScore({ members: [{ id: 1 }] });
    expect(result).toMatchObject({
      totalScore: 0,
      hasCreditHistory: false,
      band: 'Insufficient data'
    });
    expect(Object.values(result.breakdown).every((item) => item.score === 0)).toBe(true);
  });
});
