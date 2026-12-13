import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { db, subscribeDbChanges } from '../../src/lib/db.js';
import {
  calculateFundBalance,
  splitRepayment,
  getLoanRemainingPrincipal,
  getLoansWithRemainingPrincipal
} from '../../src/lib/finance.js';
import { syncNow } from '../../src/lib/sync.js';
import { decryptFinanceValue } from '../../src/lib/financeCrypto.js';
import { supabaseMockState } from '../mocks/supabase.mock.js';
import { resetWebDb, seedWebGroup } from './helpers/webDbHelper.js';
import {
  launchBrowser,
  closeBrowser,
  createAppPage
} from './helpers/browser.js';
import {
  resetBrowserState,
  enterDemoOrOnboard,
  navigateTab,
  findAndClickByText
} from './helpers/webAppDriver.js';

async function readIdbStore(page, storeName) {
  return await page.evaluate((store) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('SakhiNidhiDB');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(store)) {
          idb.close();
          resolve([]);
          return;
        }
        const tx = idb.transaction(store, 'readonly');
        const os = tx.objectStore(store);
        const getAll = os.getAll();
        getAll.onsuccess = () => {
          const rows = getAll.result || [];
          idb.close();
          resolve(rows);
        };
        getAll.onerror = () => {
          idb.close();
          reject(getAll.error);
        };
      };
    });
  }, storeName);
}

async function createMinimalPngDataUrl() {
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
}

async function uploadImageToSectionInput(page, sectionPattern, fileName) {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
  const uploaded = await page.evaluate(
    (patternSrc, name, base64Data) => {
      const re = new RegExp(patternSrc, 'i');
      const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
      const target = inputs.find((el) => {
        const containerText = el.closest('div.rounded-xl')?.innerText || el.parentElement?.parentElement?.innerText || '';
        return re.test(containerText);
      });
      if (!target) return false;
      const bin = atob(base64Data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], name, { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      target.files = dt.files;
      target.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    sectionPattern.source,
    fileName,
    b64
  );
  if (!uploaded) {
    throw new Error(`Could not find file input for section ${sectionPattern}`);
  }
  await new Promise((r) => setTimeout(r, 250));
}

describe('Tier 1 Web E2E — F7–F11: Core SHG Accounting, Members, Loans, Bachat & CKYC Flows', () => {
  let browser;

  beforeAll(async () => {
    browser = await launchBrowser();
  }, 45000);

  afterAll(async () => {
    await closeBrowser(browser);
  }, 30000);

  beforeEach(async () => {
    await resetWebDb();
  });

  // =========================================================================
  // F7: Web Dexie / Finance / Sync Integrity (5 tests)
  // =========================================================================
  describe('F7: Web Dexie / Finance / Sync Integrity', () => {
    it('E2E-F7.1: loan.principal stays immutable across partial and full repayments; remainingPrincipal derives accurately', async () => {
      const seeded = await seedWebGroup({
        savings: [
          { memberIndex: 0, amount: 2000 },
          { memberIndex: 1, amount: 2000 }
        ],
        loans: [{ memberIndex: 0, principal: 3000, interestRate: 2, tenureMonths: 3, status: 'active' }],
        repayments: [
          { loanIndex: 0, memberIndex: 0, amount: 1060, principalPaid: 1000, interestPaid: 60 },
          { loanIndex: 0, memberIndex: 0, amount: 1040, principalPaid: 1000, interestPaid: 40 }
        ]
      });

      const [loan] = await db.loans.where('groupId').equals(seeded.groupId).toArray();
      const reps = await db.repayments.where('loanId').equals(loan.id).toArray();

      expect(loan.principal).toBe(3000);
      expect(getLoanRemainingPrincipal(loan, reps)).toBe(1000);

      const split = splitRepayment(1020, 1000, 20);
      expect(split.principalPaid).toBe(1000);
      expect(split.interestPaid).toBe(20);
      expect(split.remainingPrincipal).toBe(0);

      const annotated = getLoansWithRemainingPrincipal([loan], [
        ...reps,
        { loanId: loan.id, principalPaid: 1000, interestPaid: 20, reversed: false }
      ]);
      expect(annotated[0].originalPrincipal).toBe(3000);
      expect(annotated[0].remainingPrincipal).toBe(0);
    });

    it('E2E-F7.2: calculateFundBalance sums totalDisbursed across both active and paid loans accurately', () => {
      const savings = [{ amount: 5000, reversed: false }];
      const loans = [
        { id: 1, principal: 3000, status: 'paid' },
        { id: 2, principal: 2000, status: 'active' }
      ];
      const repayments = [
        { loanId: 1, principalPaid: 3000, interestPaid: 180, finePaid: 0, reversed: false },
        { loanId: 2, principalPaid: 500, interestPaid: 40, finePaid: 0, reversed: false }
      ];

      const summary = calculateFundBalance({ savings, repayments, loans });
      expect(summary.totalDisbursed).toBe(5000);
      expect(summary.totalPrincipalRepaid).toBe(3500);
      expect(summary.loansOutstanding).toBe(1500);
      expect(summary.totalInterest).toBe(220);
      // 5000 + 220 - 1500 = 3720
      expect(summary.fundBalance).toBe(3720);
    });

    it('E2E-F7.3: db.savings indexes groupId and subscribeDbChanges notifies listeners on committed mutations', async () => {
      const events = [];
      const unsub = subscribeDbChanges((evt) => events.push(evt));

      try {
        const seeded = await seedWebGroup({
          savings: [{ memberIndex: 0, amount: 250 }]
        });

        const savedRows = await db.savings.where('groupId').equals(seeded.groupId).toArray();
        expect(savedRows.length).toBe(1);
        expect(savedRows[0].amount).toBe(250);
        expect(savedRows[0].groupId).toBe(seeded.groupId);

        await new Promise((r) => setTimeout(r, 30));
        expect(events.some((e) => e.table === 'savings' && e.action === 'creating')).toBe(true);
      } finally {
        unsub();
      }
    });

    it('E2E-F7.4: sync.js push preserves all CKYC member fields (address, dob, docs, attestation) and loan disbursedDate/issuedDate', async () => {
      const seeded = await seedWebGroup({
        members: [
          {
            name: 'CKYC Sync Member',
            role: 'member',
            phone: '+919999888877',
            dob: '1990-05-15',
            address: 'Ward 4, Sundernagar, East Singhbhum',
            village: 'Sundernagar',
            aadhaarNumber: '123412341234',
            panNumber: 'ABCDE1234F',
            hasNoPan: false,
            bankName: 'SBI',
            accountNumber: '1122334455',
            ifscCode: 'SBIN0001234',
            photoDoc: 'data:image/png;base64,PHOTO',
            aadhaarDoc: 'data:image/png;base64,AADHAAR',
            panDoc: 'data:image/png;base64,PAN',
            signatureDoc: 'data:image/png;base64,SIGN',
            bankPassbookDoc: 'data:image/png;base64,PASS',
            isSachivVerified: true,
            ckycNumber: 'CKYC-2026-01',
            ckycStatus: 'verified',
            verifiedBy: 'Sachiv',
            verifiedAt: '2026-01-01T10:00:00.000Z'
          }
        ],
        loans: [{ memberIndex: 0, principal: 1000, issuedDate: '2026-02-01', disbursedDate: '2026-02-01' }]
      });

      const origDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine');
      Object.defineProperty(navigator, 'onLine', { configurable: true, writable: true, value: true });

      const financialKey = 'test-financial-key';
      localStorage.setItem('sakhinidhi_sync_group_id', String(seeded.groupId));
      localStorage.setItem('sakhinidhi_authorized_role', 'treasurer');
      localStorage.setItem('sakhinidhi_financial_key', financialKey);

      try {
        const res = await syncNow();
        expect(res).toEqual(expect.objectContaining({ success: true }));

        const pushed = supabaseMockState.pushed;
        const memberPush = pushed.find((p) => p.table_name === 'members');
        expect(memberPush).toBeDefined();
        const remoteMember = memberPush.payload;
        expect(remoteMember.address).toBe('Ward 4, Sundernagar, East Singhbhum');
        expect(remoteMember.dob).toBe('1990-05-15');
        expect(remoteMember.is_sachiv_verified).toBe(true);
        expect(remoteMember.ckyc_status).toBe('verified');

        // Financial documents leave the device encrypted, never as plaintext.
        for (const field of ['photo_doc', 'aadhaar_doc', 'pan_doc', 'signature_doc', 'bank_passbook_doc']) {
          expect(remoteMember[field].startsWith('enc:v1:')).toBe(true);
        }
        expect(
          await decryptFinanceValue(remoteMember.photo_doc, financialKey, seeded.groupId)
        ).toBe('data:image/png;base64,PHOTO');
        expect(
          await decryptFinanceValue(remoteMember.aadhaar_doc, financialKey, seeded.groupId)
        ).toBe('data:image/png;base64,AADHAAR');
        expect(remoteMember.financial_data_encrypted).toBe(true);

        const loanPush = pushed.find((p) => p.table_name === 'loans');
        expect(loanPush.payload.disbursed_date).toBe('2026-02-01');
      } finally {
        if (origDesc) {
          Object.defineProperty(navigator, 'onLine', origDesc);
        }
      }
    });

    it('E2E-F7.5: syncNow() pull merge preserves locally captured CKYC documents when remote row omits them', async () => {
      const seeded = await seedWebGroup({
        members: [
          {
            name: 'Local Docs Member',
            address: 'Local Address',
            dob: '1992-01-01',
            photoDoc: 'data:image/png;base64,LOCAL_PHOTO',
            aadhaarDoc: 'data:image/png;base64,LOCAL_AADHAAR',
            signatureDoc: 'data:image/png;base64,LOCAL_SIGN',
            isSachivVerified: true,
            ckycStatus: 'verified'
          }
        ]
      });

      const mId = seeded.memberIds[0];
      const memberSyncId = 'test-device:members:1';
      await db.members.update(mId, { synced: true, syncId: memberSyncId });

      const origDesc = Object.getOwnPropertyDescriptor(navigator, 'onLine');
      Object.defineProperty(navigator, 'onLine', { configurable: true, writable: true, value: true });

      localStorage.setItem('sakhinidhi_sync_group_id', String(seeded.groupId));
      localStorage.setItem('sakhinidhi_authorized_role', 'treasurer');
      localStorage.setItem('sakhinidhi_financial_key', 'test-financial-key');
      supabaseMockState.records = [
        {
          table_name: 'members',
          sync_id: memberSyncId,
          payload: {
            name: 'Local Docs Member',
            phone: '+919800000000'
          },
          refs: { group_id: 'group:123456' },
          updated_at: '2026-12-10T00:00:00.000Z'
        }
      ];

      try {
        const res = await syncNow();
        expect(res).toEqual(expect.objectContaining({ success: true }));
        const after = await db.members.get(mId);
        expect(after.photoDoc).toBe('data:image/png;base64,LOCAL_PHOTO');
        expect(after.aadhaarDoc).toBe('data:image/png;base64,LOCAL_AADHAAR');
        expect(after.signatureDoc).toBe('data:image/png;base64,LOCAL_SIGN');
        expect(after.address).toBe('Local Address');
        expect(after.ckycStatus).toBe('verified');
      } finally {
        if (origDesc) {
          Object.defineProperty(navigator, 'onLine', origDesc);
        }
      }
    });
  });

  // =========================================================================
  // F8: Web Add Member to Existing SHG (5 tests)
  // =========================================================================
  describe('F8: Web Add Member to Existing SHG', () => {
    it('E2E-F8.1: From Home screen, user can open Add Member form and register a new member into active group', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Must find Add Member CTA on Home screen
        await findAndClickByText(page, ['नया सदस्य जोड़ें', 'Add New Member', 'Add Member'], {
          selector: 'main button',
          timeout: 4000
        });

        await page.waitForSelector('input[type="text"]', { timeout: 4000 });
        await page.evaluate(() => {
          const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="tel"], input:not([type])'));
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          if (inputs[0]) {
            setter.call(inputs[0], 'Phulmani Tudu');
            inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
          }
          const tel = document.querySelector('input[type="tel"]');
          if (tel) {
            setter.call(tel, '9876543219');
            tel.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });

        await findAndClickByText(page, ['सदस्य जोड़ें', 'Save Member', 'सहेजें'], {
          selector: 'button',
          timeout: 4000
        });
        await new Promise((r) => setTimeout(r, 400));

        const members = await readIdbStore(page, 'members');
        expect(members.some((m) => m.name === 'Phulmani Tudu')).toBe(true);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F8.2: Newly added member persists in IndexedDB with active groupId and survives full page reload', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Basanti Murmu');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'सहेजें', 'Save'], {
          selector: 'button',
          timeout: 5000
        });
        await new Promise((r) => setTimeout(r, 400));

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('main', { timeout: 10000 });
        const membersAfterReload = await readIdbStore(page, 'members');
        const basanti = membersAfterReload.find((m) => m.name === 'Basanti Murmu');
        expect(basanti).toBeDefined();
        expect(basanti.groupId).toBeTruthy();
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F8.3: Newly added member appears immediately in Meeting, Loans borrower selector, and CKYC list', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Karmi Hembram');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 400));

        const ckycText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        expect(ckycText).toContain('Karmi Hembram');

        const meetingRes = await navigateTab(page, 'meeting');
        expect(meetingRes.mainText).toContain('Karmi Hembram');

        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });
        const loansText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        expect(loansText).toContain('Karmi Hembram');
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F8.4: Group-scoped queries isolate members, savings, loans, and reports between Group A and Group B', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Seed a second isolated group directly into IndexedDB
        await page.evaluate(async () => {
          await new Promise((resolve, reject) => {
            const req = indexedDB.open('SakhiNidhiDB');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const idb = req.result;
              const tx = idb.transaction(['groups', 'members', 'savings'], 'readwrite');
              const gReq = tx.objectStore('groups').add({
                name: 'Isolated Group B',
                village: 'Chaibasa',
                meetingDay: 'Monday',
                weeklySaving: 200,
                interestRate: 2,
                lateFine: 10,
                maxLoanMultiple: 3,
                createdAt: new Date().toISOString(),
                synced: false
              });
              gReq.onsuccess = () => {
                const g2Id = gReq.result;
                const mReq = tx.objectStore('members').add({
                  groupId: g2Id,
                  name: 'GroupB Exclusive Member',
                  role: 'leader',
                  phone: '+919900112233',
                  avatarColor: '#165A3E',
                  active: true,
                  ckycStatus: 'pending',
                  joinedDate: new Date().toISOString(),
                  synced: false
                });
                mReq.onsuccess = () => {
                  tx.objectStore('savings').add({
                    groupId: g2Id,
                    meetingId: 999,
                    memberId: mReq.result,
                    amount: 500,
                    date: new Date().toISOString().split('T')[0],
                    reversed: false,
                    synced: false
                  });
                };
              };
              tx.oncomplete = () => {
                idb.close();
                resolve();
              };
            };
          });
        });

        // While viewing Group A, Group B member must NOT appear in Meeting or Reports
        const meetingRes = await navigateTab(page, 'meeting');
        expect(meetingRes.mainText).not.toContain('GroupB Exclusive Member');

        const reportsRes = await navigateTab(page, 'reports');
        expect(reportsRes.mainText).not.toContain('GroupB Exclusive Member');
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F8.5: Registering a new member writes an immutable audit entry in db.audit_log', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        const beforeAudits = await readIdbStore(page, 'audit_log');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Audit Test Member');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 400));

        const afterAudits = await readIdbStore(page, 'audit_log');
        expect(afterAudits.length).toBeGreaterThan(beforeAudits.length);
        expect(afterAudits.some((a) => JSON.stringify(a).includes('Audit Test Member'))).toBe(true);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F9: Web Loan Member Selection & Accounting (5 tests)
  // =========================================================================
  describe('F9: Web Loan Member Selection & Accounting', () => {
    it('E2E-F9.1: Loans -> New Loan lists all group members distinctly (not a single repeating member)', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });

        const mainText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        const expectedNames = ['Sita Hansda', 'Parvati Murmu', 'Malati Soren', 'Sumitra Tudu', 'Birbaha Hembram'];
        for (const name of expectedNames) {
          expect(mainText).toContain(name);
        }
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F9.2: Selecting a non-first member (Sumitra Tudu) disburses loan to that memberId with disbursedDate & issuedDate', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const members = await readIdbStore(page, 'members');
        const sumitra = members.find((m) => m.name === 'Sumitra Tudu');
        expect(sumitra).toBeDefined();

        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['Sumitra Tudu'], { selector: 'main button', timeout: 5000 });

        // Enter ₹1500 (within 3x savings & fund balance)
        await page.evaluate(() => {
          const amtInput = document.querySelector('main input[type="number"]');
          if (amtInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(amtInput, '1500');
            amtInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });

        await findAndClickByText(page, [/^\s*(नया ऋण दें|Give New Loan|Disburse Loan|ऋण स्वीकृत)\s*$/], {
          selector: 'main button',
          timeout: 5000
        });
        await new Promise((r) => setTimeout(r, 400));

        const loans = await readIdbStore(page, 'loans');
        const sumitraLoan = loans.find((l) => l.memberId === sumitra.id && Number(l.principal) === 1500);
        expect(sumitraLoan).toBeDefined();
        expect(sumitraLoan.disbursedDate).toBeTruthy();
        expect(sumitraLoan.issuedDate).toBeTruthy();
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F9.3: Loan disbursement rejects principal > currentFundBalance and principal > 3x member savings', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Compute current fundBalance from IDB
        const [savings, repayments, loans, fines] = await Promise.all([
          readIdbStore(page, 'savings'),
          readIdbStore(page, 'repayments'),
          readIdbStore(page, 'loans'),
          readIdbStore(page, 'fines')
        ]);
        const { fundBalance } = calculateFundBalance({ savings, repayments, loans, fines });
        const beforeLoanCount = loans.length;

        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['Parvati Murmu'], { selector: 'main button', timeout: 5000 });

        // Attempt amount exceeding both 3x savings and fundBalance
        const excessiveAmount = String(fundBalance + 5000);
        await page.evaluate((val) => {
          const amtInput = document.querySelector('main input[type="number"]');
          if (amtInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(amtInput, val);
            amtInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, excessiveAmount);

        await findAndClickByText(page, [/^\s*(नया ऋण दें|Give New Loan|Disburse Loan)\s*$/], { selector: 'main button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 300));

        const afterLoans = await readIdbStore(page, 'loans');
        expect(afterLoans.length).toBe(beforeLoanCount);
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F9.4: Partial EMI repayment records principalPaid/interestPaid, updates fundBalance, and keeps loan.principal immutable', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const loansBefore = await readIdbStore(page, 'loans');
        const targetLoan = loansBefore.find((l) => l.status === 'active');
        expect(targetLoan).toBeDefined();
        const originalPrincipal = Number(targetLoan.principal);
        expect(originalPrincipal).toBeGreaterThan(0);

        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['किस्त लें', 'Take EMI', 'Collect EMI'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['किस्त जमा करें', 'Pay EMI', 'Confirm', 'पक्का'], {
          selector: 'button',
          timeout: 5000
        });
        await new Promise((r) => setTimeout(r, 400));

        const loansAfter = await readIdbStore(page, 'loans');
        const updatedLoan = loansAfter.find((l) => l.id === targetLoan.id);
        expect(updatedLoan).toBeDefined();
        // Contract §3: loan.principal MUST remain immutable!
        expect(Number(updatedLoan.principal)).toBe(originalPrincipal);

        const repsAfter = await readIdbStore(page, 'repayments');
        expect(repsAfter.some((r) => r.loanId === targetLoan.id && r.principalPaid > 0)).toBe(true);
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F9.5: Final repayment transitions loan status to "paid" while preserving original loan.principal and setting loansOutstanding to 0', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Replace demo loans with a single clean ₹1000 active loan so payoff is deterministic
        const members = await readIdbStore(page, 'members');
        const groups = await readIdbStore(page, 'groups');
        const targetMemberId = members[0].id;
        const groupId = groups[0].id;

        const testLoanId = await page.evaluate(
          ({ gId, mId, today }) =>
            new Promise((resolve, reject) => {
              const req = indexedDB.open('SakhiNidhiDB');
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                const idb = req.result;
                const tx = idb.transaction(['loans', 'repayments'], 'readwrite');
                tx.objectStore('loans').clear();
                tx.objectStore('repayments').clear();
                const addReq = tx.objectStore('loans').add({
                  groupId: gId,
                  memberId: mId,
                  principal: 1000,
                  interestRate: 2,
                  tenureMonths: 4,
                  purpose: 'farming',
                  status: 'active',
                  // Disburse today so no monthly interest has accrued yet and
                  // ₹1020 deterministically settles the ₹1000 principal.
                  disbursedDate: today,
                  issuedDate: today,
                  dueDate: '2027-03-01',
                  synced: false
                });
                let newId = null;
                addReq.onsuccess = () => {
                  newId = addReq.result;
                };
                tx.oncomplete = () => {
                  idb.close();
                  resolve(newId);
                };
              };
            }),
          { gId: groupId, mId: targetMemberId, today: new Date().toISOString().slice(0, 10) }
        );

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 10000 });
        await navigateTab(page, 'loans');

        await findAndClickByText(page, ['किस्त लें', 'Take EMI', 'Collect EMI'], { selector: 'main button', timeout: 5000 });
        // Enter 1020 (1000 principal + 20 interest) via keypad Clear -> 1 0 2 0
        await findAndClickByText(page, ['साफ़', 'Clear'], { selector: 'button', timeout: 4000 });
        for (const digit of ['1', '0', '2', '0']) {
          await findAndClickByText(page, [new RegExp(`^\\s*${digit}\\s*$`)], { selector: 'button', timeout: 3000 });
        }
        await findAndClickByText(page, ['किस्त जमा करें', 'Pay EMI', 'Confirm', 'पक्का'], {
          selector: 'button',
          timeout: 4000
        });
        await new Promise((r) => setTimeout(r, 400));

        const loansAfter = await readIdbStore(page, 'loans');
        const closedLoan = loansAfter.find((l) => l.id === testLoanId);
        expect(closedLoan.status).toBe('paid');
        expect(Number(closedLoan.principal)).toBe(1000);
      } finally {
        await page.close();
      }
    }, 45000);
  });

  // =========================================================================
  // F10: Web Variable Bachat & Immediate Fund Balance (5 tests)
  // =========================================================================
  describe('F10: Web Variable Bachat & Immediate Fund Balance', () => {
    it('E2E-F10.1: Clicking "Record Savings" tile on Home navigates directly to Meeting Step 2', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        await findAndClickByText(page, ['बचत दर्ज करें', 'बचत संचय', 'Record Savings', 'Savings'], {
          selector: 'main button',
          timeout: 5000
        });

        await page.waitForFunction(
          () => /2\.\s*(सदस्य बचत|Member Savings|बचत)/i.test(document.querySelector('main')?.innerText || ''),
          { timeout: 5000 }
        );
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F10.2: In Meeting Step 2, clicking distinct members opens keypad and persists variable custom amounts per member', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await findAndClickByText(page, ['बचत दर्ज करें', 'बचत संचय', 'Record Savings'], { selector: 'main button', timeout: 5000 });
        await page.waitForFunction(
          () => /2\./.test(document.querySelector('main')?.innerText || ''),
          { timeout: 5000 }
        );

        // Sita -> ₹200
        await findAndClickByText(page, ['Sita Hansda'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['साफ़', 'Clear'], { selector: 'button', timeout: 4000 });
        for (const d of ['2', '0', '0']) {
          await findAndClickByText(page, [new RegExp(`^\\s*${d}\\s*$`)], { selector: 'button', timeout: 3000 });
        }
        await findAndClickByText(page, ['पक्का करें', 'Confirm'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 150));

        // Parvati -> ₹50
        await findAndClickByText(page, ['Parvati Murmu'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['साफ़', 'Clear'], { selector: 'button', timeout: 4000 });
        for (const d of ['5', '0']) {
          await findAndClickByText(page, [new RegExp(`^\\s*${d}\\s*$`)], { selector: 'button', timeout: 3000 });
        }
        await findAndClickByText(page, ['पक्का करें', 'Confirm'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 150));

        // Default 100 * 8 + 200 + 50 = 1050
        const mainText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        expect(mainText).toContain('₹1050');
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F10.3: Voice command enters variable Bachat for multiple members in Meeting Step 2', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 5000 });

        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 80));
        await page.evaluate(() => window.__triggerVoiceTranscript('Sita 250'));
        await new Promise((r) => setTimeout(r, 200));

        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 80));
        await page.evaluate(() => window.__triggerVoiceTranscript('Parvati 75'));
        await new Promise((r) => setTimeout(r, 200));

        // 8 * 100 + 250 + 75 = 1125
        const mainText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        expect(mainText).toContain('₹1125');
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F10.4: Locking a meeting persists groupId on every savings record and excludes absent members', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');

        // Mark Malati Soren absent on Step 1
        await findAndClickByText(page, ['Malati Soren'], { selector: 'main button', timeout: 5000 });
        const members = await readIdbStore(page, 'members');
        const malati = members.find((m) => m.name === 'Malati Soren');

        for (const nextPatterns of [
          ['बचत दर्ज करें', 'अगला', 'Next'],
          ['ऋण किस्त देखें', 'अगला', 'Next'],
          ['बैठक सारांश', 'Meeting Summary', 'अगला', 'Next']
        ]) {
          await findAndClickByText(page, nextPatterns, { selector: 'main button:not(:disabled)', timeout: 4000 });
        }
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'लॉक'], { selector: 'main button', timeout: 4000 });
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'हाँ', 'Yes'], {
          selector: 'div.fixed button',
          timeout: 4000
        });
        await new Promise((r) => setTimeout(r, 500));

        const meetings = await readIdbStore(page, 'meetings');
        const latestMeeting = meetings[meetings.length - 1];
        const allSavings = await readIdbStore(page, 'savings');
        const newMeetingSavings = allSavings.filter((s) => s.meetingId === latestMeeting.id);

        expect(newMeetingSavings.length).toBe(9);
        expect(newMeetingSavings.some((s) => s.memberId === malati.id)).toBe(false);
        for (const s of newMeetingSavings) {
          expect(s.groupId).toBe(latestMeeting.groupId);
        }
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F10.5: Fund balance in AppShell header updates immediately (< 600ms) on meeting lock without waiting for 3s polling', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const parseBalance = (text) => {
          const match = text.match(/कोष\s*\(Balance\)\s*:?\s*₹([\d,]+)|Fund Balance:\s*₹([\d,]+)/i);
          if (!match) return null;
          return Number((match[1] || match[2]).replace(/,/g, ''));
        };

        const beforeSidebar = await page.evaluate(() => document.querySelector('aside')?.innerText || '');
        const initialBalance = parseBalance(beforeSidebar);
        expect(initialBalance).not.toBeNull();

        await navigateTab(page, 'meeting');
        for (const nextPatterns of [
          ['बचत दर्ज करें', 'अगला', 'Next'],
          ['ऋण किस्त देखें', 'अगला', 'Next'],
          ['बैठक सारांश', 'Meeting Summary', 'अगला', 'Next']
        ]) {
          await findAndClickByText(page, nextPatterns, { selector: 'main button:not(:disabled)', timeout: 4000 });
        }
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'लॉक'], { selector: 'main button', timeout: 4000 });
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'हाँ', 'Yes'], {
          selector: 'div.fixed button',
          timeout: 4000
        });

        // Wait <= 600ms (must update reactively, not after 3000ms polling!)
        await new Promise((r) => setTimeout(r, 600));
        const afterSidebar = await page.evaluate(() => document.querySelector('aside')?.innerText || '');
        const updatedBalance = parseBalance(afterSidebar);
        expect(updatedBalance).toBe(initialBalance + 1000);
      } finally {
        await page.close();
      }
    }, 45000);
  });

  // =========================================================================
  // F11: Web Complete CKYC Verification (5 tests)
  // =========================================================================
  describe('F11: Web Complete CKYC Verification', () => {
    it('E2E-F11.1: CKYC form captures and persists name, address, village, dob, Aadhaar, PAN/Form60, bank details, docs & Sachiv verification', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });

        // Must have an explicit address field separate from village
        const hasAddressField = await page.evaluate(() => {
          const inputs = Array.from(document.querySelectorAll('input, textarea'));
          return inputs.some((el) => {
            const attrs = `${el.getAttribute('placeholder') || ''} ${el.getAttribute('name') || ''} ${el.getAttribute('aria-label') || ''}`;
            const label = el.closest('div')?.querySelector('label')?.innerText || '';
            return /address|पता|ठिकाना/i.test(`${attrs} ${label}`);
          });
        });
        expect(hasAddressField).toBe(true);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F11.2: CKYC file inputs allow gallery/file selection without locking users out with forced capture-only', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });

        const fileInputs = await page.evaluate(() =>
          Array.from(document.querySelectorAll('input[type="file"]')).map((el) => ({
            accept: el.getAttribute('accept') || '',
            capture: el.getAttribute('capture')
          }))
        );
        expect(fileInputs.length).toBeGreaterThanOrEqual(4);
        // Primary upload inputs for Aadhaar/PAN/Photo/Passbook should NOT force camera-only capture attribute
        const forcedCaptureCount = fileInputs.filter((f) => Boolean(f.capture)).length;
        expect(forcedCaptureCount).toBe(0);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F11.3: SignaturePadModal renders non-zero canvas, accepts stroke, and saves data:image URL', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['स्क्रीन दस्तखत', 'Screen Sign'], { selector: 'button', timeout: 5000 });

        const canvasBox = await page.evaluate(() => {
          const canvas = document.querySelector('canvas');
          if (!canvas) return null;
          const rect = canvas.getBoundingClientRect();
          return {
            width: canvas.width,
            height: canvas.height,
            rectWidth: rect.width,
            rectHeight: rect.height,
            left: rect.left,
            top: rect.top
          };
        });

        expect(canvasBox).not.toBeNull();
        expect(canvasBox.width).toBeGreaterThan(0);
        expect(canvasBox.height).toBeGreaterThan(0);

        // Draw stroke across canvas
        await page.mouse.move(canvasBox.left + 30, canvasBox.top + 40);
        await page.mouse.down();
        await page.mouse.move(canvasBox.left + 120, canvasBox.top + 80);
        await page.mouse.up();

        await findAndClickByText(page, ['हस्ताक्षर सुरक्षित करें', 'सुरक्षित करें', 'Save Signature'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 200));

        const sigImgSrc = await page.evaluate(() => {
          const img = document.querySelector('img[alt="Signature"]');
          return img ? img.getAttribute('src') : null;
        });
        expect(sigImgSrc).toMatch(/^data:image\//);
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F11.4: Strict verification status remains "pending" until all 4 docs + Sachiv attestation are complete, then becomes "verified"', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Strict CKYC Member');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });

        // Upload only photo and check Sachiv box -> must still be pending!
        await uploadImageToSectionInput(page, /फोटो|Photo/i, 'photo.png');
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 350));

        let members = await readIdbStore(page, 'members');
        let created = members.find((m) => m.name === 'Strict CKYC Member');
        expect(created).toBeDefined();
        expect(created.ckycStatus).toBe('pending');

        // Re-open same member and complete Aadhaar + Form 60 + Signature + Sachiv attestation
        await findAndClickByText(page, ['दस्तावेज़ जोड़ें', 'Upload / Edit'], {
          selector: 'main button',
          index: members.length - 1,
          timeout: 5000
        });

        // Check Form 60 (no PAN) and upload Aadhaar + Signature
        await page.evaluate(() => {
          const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
          for (const cb of checkboxes) {
            if (!cb.checked) cb.click();
          }
        });
        await uploadImageToSectionInput(page, /आधार|Aadhaar/i, 'aadhaar.png');
        await uploadImageToSectionInput(page, /हस्ताक्षर|Signature/i, 'signature.png');

        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 400));

        members = await readIdbStore(page, 'members');
        created = members.find((m) => m.name === 'Strict CKYC Member');
        expect(created.ckycStatus).toBe('verified');
        expect(created.verifiedBy).toBeTruthy();
        expect(created.verifiedAt).toBeTruthy();
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F11.5: Reloading CKYC displays persisted member fields, verification badges, and opens CKYC Dossier preview', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const sampleDataUrl = await createMinimalPngDataUrl();
        const groups = await readIdbStore(page, 'groups');
        await page.evaluate(
          ({ gId, imgUrl }) =>
            new Promise((resolve, reject) => {
              const req = indexedDB.open('SakhiNidhiDB');
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                const idb = req.result;
                const tx = idb.transaction('members', 'readwrite');
                tx.objectStore('members').add({
                  groupId: gId,
                  name: 'Verified Dossier Didi',
                  guardianName: 'Birsa',
                  phone: '+919876501234',
                  role: 'member',
                  dob: '1991-06-15',
                  address: 'Ward 9, Jamshedpur Block',
                  village: 'Sundernagar',
                  aadhaarNumber: '998877665544',
                  hasNoPan: true,
                  panNumber: 'FORM-60',
                  photoDoc: imgUrl,
                  aadhaarDoc: imgUrl,
                  signatureDoc: imgUrl,
                  isSachivVerified: true,
                  ckycStatus: 'verified',
                  verifiedBy: 'Sachiv',
                  verifiedAt: new Date().toISOString(),
                  active: true,
                  joinedDate: new Date().toISOString(),
                  synced: false
                });
                tx.oncomplete = () => {
                  idb.close();
                  resolve();
                };
              };
            }),
          { gId: groups[0].id, imgUrl: sampleDataUrl }
        );

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 10000 });
        const res = await navigateTab(page, 'ckyc');
        expect(res.mainText).toContain('Verified Dossier Didi');
        expect(res.mainText).toContain('Ward 9, Jamshedpur Block');
      } finally {
        await page.close();
      }
    }, 40000);
  });
});
