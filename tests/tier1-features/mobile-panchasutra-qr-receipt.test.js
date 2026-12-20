import { describe, it, expect, vi } from 'vitest';

import { calculatePanchasutraCompliance } from '../../mobile/src/services/panchasutra.js';
import { encodeQrMatrix, generateQrSvg } from '../../mobile/src/services/qrCode.js';
import {
  buildOfflineReceiptPayload,
  generateReceiptHtml,
  shareMemberReceiptPdf
} from '../../mobile/src/services/receiptPdf.js';

describe('Tier 1: Mobile Panchasutra Compliance & Offline QR Digital Passbook', () => {
  it('marks SHG Bank Loan Ready when all 5 Panchasutra pillars pass', () => {
    const res = calculatePanchasutraCompliance({
      members: [{ id: 1 }, { id: 2 }],
      meetings: [
        { id: 1, status: 'locked' },
        { id: 2, status: 'locked' }
      ],
      attendance: [
        { status: 'present' },
        { status: 'present' },
        { status: 'present' },
        { status: 'absent' }
      ],
      savings: [
        { amount: 100, reversed: false },
        { amount: 100, reversed: false },
        { amount: 100, reversed: false },
        { amount: 100, reversed: false }
      ],
      loans: [{ id: 1, principal: 2000, status: 'active' }],
      repayments: [{ id: 1, principal_paid: 500, reversed: false }],
      isMember: false
    });

    expect(res.passedCount).toBe(5);
    expect(res.totalPillars).toBe(5);
    expect(res.isReady).toBe(true);
    expect(res.readinessStatus).toBe('ready');
    expect(res.pillars.every((p) => p.passed)).toBe(true);
  });

  it('flags Needs Attention when loans are overdue or records are missing', () => {
    const overdueRes = calculatePanchasutraCompliance({
      members: [{ id: 1 }],
      meetings: [{ id: 1, status: 'locked' }],
      attendance: [{ status: 'present' }],
      savings: [{ amount: 100 }],
      loans: [{ id: 1, principal: 1000, status: 'overdue' }],
      repayments: [],
      isMember: false
    });

    expect(overdueRes.isReady).toBe(false);
    expect(overdueRes.readinessStatus).toBe('attention');
    expect(overdueRes.pillars.find((p) => p.id === 'regular_repayments')?.passed).toBe(false);

    const emptyRes = calculatePanchasutraCompliance({});
    expect(emptyRes.passedCount).toBe(0);
    expect(emptyRes.isReady).toBe(false);
  });

  it('generates valid QR matrix with finder patterns and crisp SVG', () => {
    const payload = '{"v":1,"m":"Sita","s":2500,"l":0}';
    const matrix = encodeQrMatrix(payload);
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix[0].length).toBe(matrix.length);
    // Top-left finder pattern outer corners are dark
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
    expect(matrix[6][6]).toBe(true);

    const svg = generateQrSvg(payload, { size: 160 });
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="160"');
    expect(svg).toContain('<rect');
  });

  it('builds deterministic signed offline receipt payload and XSS-safe HTML + PDF share', async () => {
    const built1 = buildOfflineReceiptPayload({
      groupName: 'Sakhi Mandal',
      memberName: 'Parvati <script>alert(1)</script>',
      role: 'सचिव',
      type: 'meeting_receipt',
      amount: 100,
      totalSavings: 1500,
      loanBalance: 500,
      date: '2026-12-20',
      ckycVerified: true
    });
    const built2 = buildOfflineReceiptPayload({
      groupName: 'Sakhi Mandal',
      memberName: 'Parvati <script>alert(1)</script>',
      role: 'सचिव',
      type: 'meeting_receipt',
      amount: 100,
      totalSavings: 1500,
      loanBalance: 500,
      date: '2026-12-20',
      ckycVerified: true
    });

    expect(built1.sig).toMatch(/^[0-9A-F]{8}$/);
    expect(built1.payloadString).toBe(built2.payloadString);

    const html = generateReceiptHtml({
      groupName: 'Sakhi Mandal',
      memberName: 'Parvati <script>alert(1)</script>',
      role: 'सचिव',
      type: 'meeting_receipt',
      amount: 100,
      totalSavings: 1500,
      loanBalance: 500,
      date: '2026-12-20',
      ckycVerified: true
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<svg');
    expect(html).toContain('1,500');

    const shareMock = vi.fn(async () => {});
    const uri = await shareMemberReceiptPdf(
      {
        groupName: 'Sakhi Mandal',
        memberName: 'Parvati Murmu',
        totalSavings: 1500,
        loanBalance: 500
      },
      {
        printToFileAsync: vi.fn(async () => ({ uri: 'file:///tmp/receipt.pdf' })),
        isAvailableAsync: vi.fn(async () => true),
        shareAsync: shareMock
      }
    );
    expect(uri).toBe('file:///tmp/receipt.pdf');
    expect(shareMock).toHaveBeenCalledTimes(1);
  });
});
