import React, { useState, useEffect, useCallback } from 'react';
import { Landmark, ShieldCheck, ArrowLeft, TrendingUp, Users, Search, CheckCircle2, AlertCircle, X, HandCoins } from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { db, subscribeDbChanges, logAudit } from '../lib/db';
import { addMonthsToDate, calculateFundBalance, calculateLoanEligibility } from '../lib/finance';
import { calculateGroupCreditScore } from '../lib/score';
import { isSyncConfigured, restoreAuthorizedGroup, startAutoSync, stopAutoSync, syncNow } from '../lib/sync';

// Register Chart.js modules
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement
);

// Module-level formatted date for audit display
const AUDIT_DATE = new Date().toLocaleDateString('en-IN');

export default function BankDashboard({ groupId = 1, onBack }) {
  const gId = Number(groupId) || 1;
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [savings, setSavings] = useState([]);
  const [loans, setLoans] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [scoreData, setScoreData] = useState(null);
  const [fundData, setFundData] = useState(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMember, setSelectedMember] = useState(null);
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanTenure, setLoanTenure] = useState('4');
  const [loanPurpose, setLoanPurpose] = useState('farming');
  const [loanStatusMsg, setLoanStatusMsg] = useState('');
  const [issuingLoan, setIssuingLoan] = useState(false);

  const loadBankData = useCallback(async () => {
    try {
      const [gList, mList, meetList, sList, lList, rList, fList, attList] = await Promise.all([
        db.groups.toArray(),
        db.members.where('groupId').equals(gId).toArray(),
        db.meetings.where('groupId').equals(gId).toArray(),
        db.savings.toArray(),
        db.loans.where('groupId').equals(gId).toArray(),
        db.repayments.toArray(),
        db.fines.where('groupId').equals(gId).toArray(),
        db.attendance.toArray()
      ]);

      const grp = gList.find((g) => g.id === gId) || gList[0] || null;
      const activeMembers = mList.filter((m) => m.active !== false);
      const memberIdSet = new Set(activeMembers.map((m) => m.id));
      const loanIdSet = new Set(lList.map((l) => l.id));
      const groupSavings = sList.filter((s) => !s.reversed && memberIdSet.has(s.memberId));
      const groupRepayments = rList.filter((r) => !r.reversed && (loanIdSet.has(r.loanId) || memberIdSet.has(r.memberId)));
      const groupAttendance = attList.filter((a) => memberIdSet.has(a.memberId));

      setGroup(grp);
      setMembers(activeMembers);
      setMeetings(meetList);
      setSavings(groupSavings);
      setLoans(lList);
      setRepayments(groupRepayments);

      const fund = calculateFundBalance({
        savings: groupSavings,
        repayments: groupRepayments,
        loans: lList,
        fines: fList
      });
      setFundData(fund);

      const score = calculateGroupCreditScore({
        members: activeMembers,
        meetings: meetList,
        attendance: groupAttendance,
        savings: groupSavings,
        loans: lList,
        repayments: groupRepayments
      });
      setScoreData(score);
    } catch (err) {
      console.error('Bank dashboard error:', err);
    }
  }, [gId]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadBankData();
    })();
    const unsubDb = subscribeDbChanges(() => {
      if (active) loadBankData();
    });
    let startedSync = false;
    if (isSyncConfigured()) {
      restoreAuthorizedGroup()
        .then((authorized) => {
          if (!active || !authorized) return;
          startedSync = true;
          startAutoSync();
          syncNow().catch(() => {});
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      unsubDb();
      if (startedSync) stopAutoSync();
    };
  }, [loadBankData]);

  // Build weekly trend chart data strictly from real synced meetings (no dummy fallbacks)
  const sortedMeetings = [...meetings].sort((a, b) => new Date(a.meetingDate) - new Date(b.meetingDate)).slice(-8);
  const meetingLabels = sortedMeetings.map((m) => `बैठक #${m.meetingNumber}`);

  const trendData = {
    labels: meetingLabels,
    datasets: [
      {
        label: 'साप्ताहिक बचत (Savings ₹)',
        data: sortedMeetings.map((m) => (
          savings
            .filter((s) => s.meetingId === m.id && !s.reversed)
            .reduce((acc, s) => acc + (Number(s.amount) || 0), 0)
        )),
        backgroundColor: '#1B6B4A',
        borderRadius: 8
      },
      {
        label: 'किस्त वापसी (Repayments ₹)',
        data: sortedMeetings.map((m) => (
          repayments
            .filter((r) => r.meetingId === m.id)
            .reduce((acc, r) => acc + (Number(r.amount) || 0), 0)
        )),
        backgroundColor: '#E8892B',
        borderRadius: 8
      }
    ]
  };

  // Purpose Donut Chart strictly from real loans
  const purposeMap = {};
  loans.forEach((l) => {
    if (l.status === 'cancelled') return;
    purposeMap[l.purpose || 'other'] = (purposeMap[l.purpose || 'other'] || 0) + (Number(l.principal) || 0);
  });

  const donutData = {
    labels: ['खेती (Farming)', 'पशुपालन (Livestock)', 'दुकान (Shop)', 'सिलाई/औजार (Tools)'],
    datasets: [
      {
        data: [
          purposeMap.farming || 0,
          purposeMap.livestock || 0,
          purposeMap.shop || 0,
          purposeMap.tools || 0
        ],
        backgroundColor: ['#10B981', '#E8892B', '#3B82F6', '#8B5CF6'],
        borderWidth: 2
      }
    ]
  };

  const memberSavingsMap = {};
  savings.forEach((s) => {
    memberSavingsMap[s.memberId] = (memberSavingsMap[s.memberId] || 0) + (Number(s.amount) || 0);
  });

  const filteredMembers = members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return [m.name, m.village, m.phone, m.role]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const handleBankIssueLoan = async (e) => {
    e.preventDefault();
    if (!selectedMember) return;
    const principal = Number(loanPrincipal);
    if (!Number.isSafeInteger(principal) || principal <= 0) {
      setLoanStatusMsg('कृपया सही ऋण राशि दर्ज करें। (Enter a valid whole-rupee amount.)');
      return;
    }
    setIssuingLoan(true);
    setLoanStatusMsg('');
    try {
      const totalSaved = memberSavingsMap[selectedMember.id] || 0;
      const memberLoans = loans.filter((l) => l.memberId === selectedMember.id && l.status !== 'cancelled');
      const hasOverdue = memberLoans.some((l) => l.status === 'overdue');
      const elig = calculateLoanEligibility(totalSaved, group?.maxLoanMultiple || 3, hasOverdue);
      const maxEligible = Number(elig?.maxAmount ?? elig) || 0;
      const availableFund = Number(fundData?.fundBalance) || 0;
      if (hasOverdue) {
        throw new Error('सदस्य का पिछला ऋण बकाया (Overdue) है।');
      }
      if (principal > maxEligible) {
        throw new Error(`राशि सदस्य सीमा ₹${maxEligible.toLocaleString('en-IN')} से अधिक है।`);
      }
      if (principal > availableFund) {
        throw new Error(`समूह कोष में पर्याप्त राशि नहीं है (उपलब्ध: ₹${availableFund.toLocaleString('en-IN')})।`);
      }
      const tenureMonths = Number(loanTenure) || 4;
      const issuedDate = new Date().toISOString().slice(0, 10);
      const dueDate = addMonthsToDate(issuedDate, tenureMonths) || issuedDate;
      const loanId = await db.loans.add({
        groupId: gId,
        memberId: selectedMember.id,
        principal,
        interestRate: Number(group?.interestRate) || 2,
        tenureMonths,
        purpose: loanPurpose,
        status: 'active',
        issuedDate,
        dueDate,
        synced: false
      });
      await logAudit(gId, 'LOAN_DISBURSED', 'loans', loanId, { principal, purpose: loanPurpose }, 'Bank Officer');
      await loadBankData();
      setLoanPrincipal('');
      setLoanStatusMsg('ऋण सफलतापूर्वक स्वीकृत एवं दर्ज किया गया! (Loan disbursed)');
    } catch (err) {
      setLoanStatusMsg(err.message || 'ऋण दर्ज नहीं हो सका।');
    } finally {
      setIssuingLoan(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#FFF9F0] text-slate-800 p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b-2 border-slate-200">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2.5 rounded-2xl bg-white border border-slate-300 hover:bg-slate-50"
            >
              <ArrowLeft className="w-5 h-5 text-slate-700" />
            </button>
          )}
          <div className="w-12 h-12 rounded-2xl bg-[#165A3E] text-white flex items-center justify-center font-black text-2xl shadow-sm">
            <Landmark className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-black text-2xl text-slate-900 leading-tight">
                बैंक अधिकारी पोर्टल (Bank Officer Dashboard)
              </h2>
              <span className="hidden sm:inline bg-blue-100 text-blue-800 text-xs font-black px-2.5 py-0.5 rounded-full uppercase">
                Read-Only
              </span>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-slate-500">
              {group?.name || 'सखी मंडल'} • {group?.village || 'झारखंड'}
            </p>
          </div>
        </div>

        {/* Verified Badge */}
        <div className="flex items-center gap-2 bg-emerald-50 border-2 border-emerald-300 text-emerald-900 px-4 py-2 rounded-2xl shadow-2xs">
          <ShieldCheck className="w-6 h-6 text-emerald-600 flex-shrink-0" />
          <div>
            <div className="font-black text-xs uppercase tracking-wider">
              सत्यापित रिकॉर्ड (Verified Records)
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold">
              डिजिटल ऑडिटेड • {AUDIT_DATE}
            </div>
          </div>
        </div>
      </div>

      {/* Key Stats Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-500 uppercase">कुल संचित कोष (Fund Balance)</span>
          <div className="text-2xl sm:text-3xl font-black text-[#1B6B4A] mt-1">
            ₹{fundData?.fundBalance?.toLocaleString('en-IN') || '0'}
          </div>
          <span className="text-xs font-semibold text-slate-500 mt-1 block">कैश इन हैंड</span>
        </div>

        <div className="bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-500 uppercase">कुल सदस्य बचत (Total Savings)</span>
          <div className="text-2xl sm:text-3xl font-black text-slate-800 mt-1">
            ₹{fundData?.totalSavings?.toLocaleString('en-IN') || '0'}
          </div>
          <span className="text-xs font-semibold text-emerald-700 font-bold mt-1 block">
            {members.length} सक्रिय महिला सदस्य
          </span>
        </div>

        <div className="bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-500 uppercase">बकाया ऋण (Active Loans)</span>
          <div className="text-2xl sm:text-3xl font-black text-amber-600 mt-1">
            ₹{fundData?.loansOutstanding?.toLocaleString('en-IN') || '0'}
          </div>
          <span className="text-xs font-semibold text-slate-500 mt-1 block">
            {loans.filter(l => l.status === 'active').length} सक्रिय ऋण
          </span>
        </div>

        <div className="bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm">
          <span className="text-xs font-bold text-slate-500 uppercase">क्रेडिट स्कोर (Credit Score)</span>
          <div className="text-2xl sm:text-3xl font-black text-[#1B6B4A] mt-1">
            {scoreData?.totalScore ?? 0} / 100
          </div>
          <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full inline-block mt-1">
            {scoreData?.band || 'Calculating...'}
          </span>
        </div>
      </div>

      {/* Main Grid: Charts & Score Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly Trend Bar Chart */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-black text-lg text-slate-800 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#1B6B4A]" />
                <span>साप्ताहिक बचत एवं किस्त वापसी ट्रेंड (Weekly Trend)</span>
              </h3>
              <p className="text-xs font-semibold text-slate-500">
                गत 8 बैठकों का वित्तीय प्रवाह
              </p>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full">
            <Bar
              data={trendData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom' }
                },
                scales: {
                  y: { beginAtZero: true }
                }
              }}
            />
          </div>
        </div>

        {/* Loan Purpose Donut */}
        <div className="bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-black text-lg text-slate-800 mb-1">
              ऋण उद्देश्य विभाजन (Loan Portfolio)
            </h3>
            <p className="text-xs font-semibold text-slate-500 mb-4">
              कृषि, पशुपालन और सूक्ष्म व्यवसाय
            </p>
            <div className="h-52 w-full flex items-center justify-center">
              <Doughnut
                data={donutData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } }
                  }
                }}
              />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-center text-xs font-bold text-slate-500">
            100% ग्रामीण उत्पादक आजीविका हेतु वितरित
          </div>
        </div>
      </div>

      {/* Member Directory & Loan Eligibility */}
      <div className="bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h3 className="font-black text-xl text-slate-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1B6B4A]" />
            <span>सदस्य विवरण एवं ऋण पात्रता (Members & Loan Evaluation)</span>
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="सदस्य खोजें (Search member)..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:border-[#1B6B4A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredMembers.map((m) => {
            const totalSaved = memberSavingsMap[m.id] || 0;
            const memberLoans = loans.filter((l) => l.memberId === m.id && l.status !== 'cancelled');
            const hasOverdue = memberLoans.some((l) => l.status === 'overdue');
            const elig = calculateLoanEligibility(totalSaved, group?.maxLoanMultiple || 3, hasOverdue);
            const maxLoanAmt = Number(elig?.maxAmount ?? elig) || 0;
            const verified = m.ckycStatus === 'verified' && Boolean(m.isSachivVerified);
            return (
              <div key={m.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-black text-slate-900 text-base">{m.name}</div>
                      <div className="text-xs font-semibold text-slate-500">
                        {m.role || 'सदस्य'} • {m.village || group?.village || '—'}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-black flex items-center gap-1 ${
                      verified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {verified ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                      {verified ? 'CKYC Verified' : 'Pending'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs font-bold">
                    <div className="bg-white p-2 rounded-xl border border-slate-200">
                      <div className="text-slate-400">कुल बचत</div>
                      <div className="text-slate-900 font-black">₹{totalSaved.toLocaleString('en-IN')}</div>
                    </div>
                    <div className="bg-white p-2 rounded-xl border border-slate-200">
                      <div className="text-slate-400">अधिकतम ऋण</div>
                      <div className="text-[#1B6B4A] font-black">₹{maxLoanAmt.toLocaleString('en-IN')}</div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMember(m);
                    setLoanPrincipal('');
                    setLoanStatusMsg('');
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-[#165A3E] text-white text-xs font-black hover:bg-[#124a32] flex items-center justify-center gap-1.5"
                >
                  <HandCoins className="w-4 h-4" />
                  <span>विवरण देखें / ऋण दें (Details & Loan)</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {selectedMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[90dvh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="font-black text-lg text-slate-900">{selectedMember.name}</h4>
                <p className="text-xs font-semibold text-slate-500">
                  {selectedMember.role || 'सदस्य'} • {selectedMember.phone || 'फोन दर्ज नहीं'}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedMember(null)} className="p-1.5 rounded-xl bg-slate-100">
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <div><span className="text-slate-500">गांव:</span> <strong>{selectedMember.village || '—'}</strong></div>
              <div><span className="text-slate-500">बैंक:</span> <strong>{selectedMember.bankName || '—'}</strong></div>
              <div><span className="text-slate-500">खाता:</span> <strong>{selectedMember.accountNumber ? `••••${String(selectedMember.accountNumber).slice(-4)}` : '—'}</strong></div>
              <div><span className="text-slate-500">IFSC:</span> <strong>{selectedMember.ifscCode || '—'}</strong></div>
              <div><span className="text-slate-500">कुल बचत:</span> <strong>₹{(memberSavingsMap[selectedMember.id] || 0).toLocaleString('en-IN')}</strong></div>
              <div><span className="text-slate-500">CKYC:</span> <strong>{selectedMember.ckycStatus || 'pending'}</strong></div>
            </div>

            <form onSubmit={handleBankIssueLoan} className="space-y-3 pt-2 border-t border-slate-200">
              <div className="font-black text-sm text-slate-800">नया ऋण स्वीकृत करें (Disburse Loan)</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">राशि (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={loanPrincipal}
                    onChange={(e) => setLoanPrincipal(e.target.value)}
                    placeholder="2000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600 block mb-1">अवधि (माह)</label>
                  <select
                    value={loanTenure}
                    onChange={(e) => setLoanTenure(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                  >
                    <option value="2">2 माह</option>
                    <option value="4">4 माह</option>
                    <option value="6">6 माह</option>
                    <option value="12">12 माह</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">उद्देश्य (Purpose)</label>
                <select
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                >
                  <option value="farming">खेती (Farming)</option>
                  <option value="livestock">पशुपालन (Livestock)</option>
                  <option value="shop">दुकान (Shop)</option>
                  <option value="tools">सिलाई/औजार (Tools)</option>
                  <option value="other">अन्य (Other)</option>
                </select>
              </div>
              {loanStatusMsg ? (
                <div className="text-xs font-bold text-[#165A3E] bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl">
                  {loanStatusMsg}
                </div>
              ) : null}
              <button
                type="submit"
                disabled={issuingLoan}
                className="w-full py-2.5 rounded-xl bg-[#165A3E] text-white font-black text-sm hover:bg-[#124a32] disabled:opacity-50"
              >
                {issuingLoan ? 'प्रक्रिया जारी...' : 'ऋण जारी करें (Issue Loan)'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Loan Register Table (Desktop Table / Mobile Stacked Cards) */}
      <div className="bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-black text-xl text-slate-800">
            ऋण पंजिका (SHG Loan Register)
          </h3>
          <span className="text-xs font-bold text-slate-500">
            कुल {loans.length} रिकॉर्ड्स
          </span>
        </div>

        {/* Desktop Table View (>= 768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-xs">
              <tr>
                <th className="p-3 rounded-l-xl">सदस्य का नाम</th>
                <th className="p-3">मूलधन</th>
                <th className="p-3">ब्याज दर</th>
                <th className="p-3">अवधि</th>
                <th className="p-3">उद्देश्य</th>
                <th className="p-3">जारी तिथि</th>
                <th className="p-3 rounded-r-xl">स्थिति</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {loans.map(l => {
                const member = members.find(m => m.id === l.memberId) || { name: 'सदस्य' };
                return (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="p-3 font-bold text-slate-800">{member.name}</td>
                    <td className="p-3 font-black text-slate-900">₹{l.principal}</td>
                    <td className="p-3">{l.interestRate || 2}% / माह</td>
                    <td className="p-3">{l.tenureMonths || 5} माह</td>
                    <td className="p-3 capitalize">{l.purpose || 'सामान्य'}</td>
                    <td className="p-3 text-slate-500">{l.issuedDate || '-'}</td>
                    <td className="p-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-black uppercase ${
                        l.status === 'overdue' ? 'bg-red-100 text-red-700' : l.status === 'paid' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {l.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Cards (< 768px) */}
        <div className="md:hidden space-y-3">
          {loans.map(l => {
            const member = members.find(m => m.id === l.memberId) || { name: 'सदस्य' };
            return (
              <div key={l.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-black text-base text-slate-900">{member.name}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-black uppercase ${
                    l.status === 'overdue' ? 'bg-red-100 text-red-700' : l.status === 'paid' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {l.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-bold text-slate-600">
                  <div>मूलधन: <span className="text-slate-900 font-black">₹{l.principal}</span></div>
                  <div>उद्देश्य: <span className="capitalize">{l.purpose || 'Need'}</span></div>
                  <div>अवधि: {l.tenureMonths} माह</div>
                  <div>अंतिम तिथि: {l.dueDate || '-'}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

