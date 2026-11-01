import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, TextInput, Modal, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HandCoins, AlertTriangle, Send, CheckCircle2, Sprout, Store, Scissors, GraduationCap, HelpCircle, Beef, ChevronDown, Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import MemberAvatar from '../components/MemberAvatar';
import AmountKeypad from '../components/AmountKeypad';
import BigButton from '../components/BigButton';
import TripleConfirmationModal from '../components/TripleConfirmationModal';
import { db, logAudit } from '../lib/db';
import { calculateLoanEligibility, calculateMonthlyInterest, splitRepayment, calculateLateFine } from '../lib/finance';
import { sendSmsNotification, formatSmsMessage } from '../lib/sms';
import { showToast } from '../components/Toast';
import { triggerHaptic, playChime } from '../lib/voice';
import tw from '../lib/tw';

// Web `color: 'text-x bg-y'` split into RN pieces: pill background class, label text class, icon hex.
const PURPOSE_OPTIONS = [
  { id: 'farming', labelKey: 'loans.farming', icon: Sprout, bg: 'bg-emerald-50', text: 'text-emerald-700', iconColor: '#047857' },
  { id: 'livestock', labelKey: 'loans.livestock', icon: Beef, bg: 'bg-amber-50', text: 'text-amber-700', iconColor: '#B45309' },
  { id: 'shop', labelKey: 'loans.shop', icon: Store, bg: 'bg-blue-50', text: 'text-blue-700', iconColor: '#1D4ED8' },
  { id: 'tools', labelKey: 'loans.tools', icon: Scissors, bg: 'bg-purple-50', text: 'text-purple-700', iconColor: '#7E22CE' },
  { id: 'school', labelKey: 'loans.school', icon: GraduationCap, bg: 'bg-rose-50', text: 'text-rose-700', iconColor: '#BE123C' },
  { id: 'other', labelKey: 'loans.other', icon: HelpCircle, bg: 'bg-slate-50', text: 'text-slate-700', iconColor: '#334155' },
];

const TENURE_OPTIONS = [3, 4, 5, 6, 12];

// Split a list into rows of `size` (replaces CSS grid-cols-N)
const chunk = (arr, size) => {
  const rows = [];
  for (let i = 0; i < arr.length; i += size) rows.push(arr.slice(i, i + size));
  return rows;
};

export default function Loans({ group }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [loans, setLoans] = useState([]);
  const [members, setMembers] = useState([]);
  const [savings, setSavings] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [membersMap, setMembersMap] = useState({});

  const [activeView, setActiveView] = useState('list');
  const [selectedBorrower, setSelectedBorrower] = useState(null);
  const [selectedPurpose, setSelectedPurpose] = useState('farming');
  const [loanAmount, setLoanAmount] = useState('3000');
  const [tenureMonths, setTenureMonths] = useState(5);
  const [tenurePickerOpen, setTenurePickerOpen] = useState(false);

  const [repayModal, setRepayModal] = useState(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [tripleModal, setTripleModal] = useState({ isOpen: false, type: 'success', title: '', spokenMessage: '', amount: null, details: '' });

  useEffect(() => {
    loadAllLoanData();
  }, []);

  async function loadAllLoanData() {
    try {
      const [allLoans, allMembers, allSavings, allRepayments] = await Promise.all([
        db.loans.toArray(),
        db.members.toArray(),
        db.savings.toArray(),
        db.repayments.toArray()
      ]);

      const mMap = {};
      allMembers.forEach(m => { mMap[m.id] = m; });

      setLoans(allLoans);
      setMembers(allMembers);
      setSavings(allSavings);
      setRepayments(allRepayments);
      setMembersMap(mMap);
    } catch (err) {
      console.error(err);
    }
  }

  const getMemberTotalSavings = (memberId) => {
    return savings
      .filter(s => s.memberId === memberId && !s.reversed)
      .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  };

  const hasMemberOverdueLoan = (memberId) => {
    return loans.some(l => l.memberId === memberId && l.status === 'overdue');
  };

  const eligibility = selectedBorrower
    ? calculateLoanEligibility(
        getMemberTotalSavings(selectedBorrower.id),
        group?.maxLoanMultiple || 3,
        hasMemberOverdueLoan(selectedBorrower.id)
      )
    : null;

  const openLoans = loans.filter(l => l.status !== 'paid');

  const handleDisburseLoan = async () => {
    if (!selectedBorrower || !eligibility?.isEligible) {
      playChime('error');
      triggerHaptic('error');
      setTripleModal({
        isOpen: true,
        type: 'error',
        title: t('loans.eligibility_error'),
        spokenMessage: 'यह सदस्य ऋण के लिए पात्र नहीं हैं।',
        details: 'पुरानी किस्त बाकी है अथवा बचत पर्याप्त नहीं है।'
      });
      return;
    }

    const principal = Number(loanAmount) || 0;
    if (principal > eligibility.maxAmount) {
      playChime('error');
      triggerHaptic('error');
      showToast(`अधिकतम ऋण सीमा ₹${eligibility.maxAmount} है`, 'error');
      return;
    }

    try {
      playChime('cash');
      triggerHaptic('success');
      const now = new Date();
      const dueDate = new Date(now);
      dueDate.setMonth(dueDate.getMonth() + tenureMonths);

      const loanId = await db.loans.add({
        groupId: group?.id || 1,
        memberId: selectedBorrower.id,
        principal,
        interestRate: group?.interestRate || 2,
        tenureMonths,
        purpose: selectedPurpose,
        status: 'active',
        issuedDate: now.toISOString().split('T')[0],
        dueDate: dueDate.toISOString().split('T')[0],
        synced: false
      });

      await logAudit(group?.id || 1, 'DISBURSE_LOAN', 'loans', loanId, {
        memberId: selectedBorrower.id,
        borrowerName: selectedBorrower.name,
        principal,
        tenureMonths,
        purpose: selectedPurpose
      });

      const lang = i18n.language || 'hi';
      const spoken = lang === 'en'
        ? `${selectedBorrower.name}, loan of ${principal} rupees approved`
        : `${selectedBorrower.name} को ₹${principal} रुपये का ऋण स्वीकृत हुआ`;

      setTripleModal({
        isOpen: true,
        type: 'success',
        title: `${selectedBorrower.name}`,
        spokenMessage: spoken,
        details: `${tenureMonths} ${t('loans.months')}`,
        amount: principal
      });

      await loadAllLoanData();
      setActiveView('list');
      setSelectedBorrower(null);
    } catch (err) {
      console.error(err);
      showToast('Error issuing loan', 'error');
    }
  };

  const handleConfirmRepayment = async (amountPaid) => {
    if (!repayModal) return;
    const { loan, borrower } = repayModal;

    const monthlyInt = calculateMonthlyInterest(loan.principal, loan.interestRate || 2);
    const split = splitRepayment(amountPaid, loan.principal, monthlyInt, loan.status === 'overdue' ? 20 : 0);

    try {
      playChime('cash');
      triggerHaptic('success');
      await db.repayments.add({
        loanId: loan.id,
        memberId: borrower.id,
        amount: amountPaid,
        principalPaid: split.principalPaid,
        interestPaid: split.interestPaid,
        finePaid: split.finePaid,
        date: new Date().toISOString().split('T')[0],
        reversed: false,
        synced: false
      });

      const newPrincipal = split.remainingPrincipal;
      if (newPrincipal <= 0) {
        await db.loans.update(loan.id, { status: 'paid', principal: 0 });
      } else {
        await db.loans.update(loan.id, { principal: newPrincipal });
      }

      await logAudit(group?.id || 1, 'LOAN_REPAYMENT', 'repayments', loan.id, {
        borrowerName: borrower.name,
        amount: amountPaid,
        principalPaid: split.principalPaid,
        interestPaid: split.interestPaid
      });

      const lang = i18n.language || 'hi';
      const spokenMap = {
        hi: `${borrower.name}, किस्त ₹${amountPaid} रुपये जमा`,
        sat: `${borrower.name}, ᱠᱤᱥᱛᱤ ${amountPaid} ᱴᱟᱠᱟ ᱡᱚᱢᱟ ᱮᱱᱟ`,
        ho: `${borrower.name}, किस्ती ${amountPaid} टका जमा हुबाएना`,
        mun: `${borrower.name}, किस्ती ${amountPaid} टका जमा जाना`,
        en: `${borrower.name}, installment ${amountPaid} rupees deposited`
      };
      const spoken = spokenMap[lang] || spokenMap.hi;

      const openTriple = () => setTripleModal({
        isOpen: true,
        type: 'success',
        title: `${borrower.name}`,
        spokenMessage: spoken,
        details: `${t('loans.balance_principal')}: ₹${split.principalPaid} • ${t('loans.monthly_interest')}: ₹${split.interestPaid}`,
        amount: amountPaid
      });

      setRepayModal(null);
      // iOS cannot present a new Modal while the repay sheet is still dismissing
      if (Platform.OS === 'ios') setTimeout(openTriple, 400);
      else openTriple();
      await loadAllLoanData();
    } catch (err) {
      console.error(err);
      showToast('Error recording repayment', 'error');
    }
  };

  const handleSendSms = (loan) => {
    playChime('tap');
    triggerHaptic('tap');
    const borrower = membersMap[loan.memberId];
    if (!borrower) return;

    const msg = formatSmsMessage({
      type: loan.status === 'overdue' ? 'overdue_alert' : 'due_reminder',
      memberName: borrower.name,
      groupName: group?.name,
      amount: loan.principal,
      dueDate: loan.dueDate,
      language: i18n.language || 'hi'
    });

    sendSmsNotification(borrower.phone, msg);
    showToast(`${t('home.sms_link_ready')}: ${borrower.name}`, 'info');
  };

  const toggleBtn = (active) => tw.style(
    'min-h-[38px] px-3.5 rounded-lg items-center justify-center flex-shrink',
    active && 'bg-[#165A3E] shadow-sm'
  );
  const toggleText = (active) => tw.style('font-bold text-xs text-center', active ? 'text-white' : 'text-slate-600');

  return (
    <View style={tw`gap-4 w-full max-w-2xl self-center`}>
      {/* Top Toggle Bar */}
      <View style={tw`flex-row items-center justify-between gap-2`}>
        <View style={tw`flex-row bg-slate-200/80 p-1 rounded-xl flex-shrink`}>
          <Pressable
            onPress={() => { playChime('tap'); setActiveView('list'); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeView === 'list' }}
            style={toggleBtn(activeView === 'list')}
          >
            <Text style={toggleText(activeView === 'list')}>
              {t('loans.active_loans')} ({openLoans.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => { playChime('tap'); setActiveView('new_loan'); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeView === 'new_loan' }}
            style={toggleBtn(activeView === 'new_loan')}
          >
            <Text style={toggleText(activeView === 'new_loan')}>
              {t('loans.give_new_loan')}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* VIEW 1: ACTIVE LOANS LIST */}
      {activeView === 'list' ? (
        <View style={tw`gap-2.5`}>
          {openLoans.length === 0 ? (
            <View style={tw`p-8 bg-white rounded-3xl border border-slate-200`}>
              <Text style={tw`font-bold text-slate-500 text-sm text-center`}>{t('meeting.no_active_loans')}</Text>
            </View>
          ) : (
            openLoans.map((loan) => {
              const borrower = membersMap[loan.memberId] || { name: 'सदस्य' };
              const isOverdue = loan.status === 'overdue';
              const monthlyInt = calculateMonthlyInterest(loan.principal, loan.interestRate || 2);
              const suggestedEmi = Math.round(loan.principal / (loan.tenureMonths || 4)) + monthlyInt;
              const purposeOpt = PURPOSE_OPTIONS.find(p => p.id === loan.purpose) || PURPOSE_OPTIONS[0];
              const PurposeIcon = purposeOpt.icon;

              return (
                <View
                  key={loan.id}
                  style={tw.style(
                    'bg-white rounded-2xl p-3.5 border',
                    // rose-50/20 over white
                    isOverdue ? 'border-rose-300 bg-[#FFFCFC]' : 'border-slate-200'
                  )}
                >
                  <View style={tw`flex-row items-start justify-between gap-3 mb-2.5`}>
                    <View style={tw`flex-row items-center gap-2.5 flex-shrink`}>
                      <View
                        style={[
                          tw`w-10 h-10 rounded-full items-center justify-center shadow-sm flex-shrink-0`,
                          { backgroundColor: borrower.avatarColor || '#165A3E' }
                        ]}
                      >
                        <Text style={tw`font-black text-white text-sm`}>
                          {borrower.name.substring(0, 2).toUpperCase()}
                        </Text>
                      </View>
                      <View style={tw`flex-shrink`}>
                        <Text style={tw`font-bold text-sm text-slate-800 leading-tight`}>
                          {borrower.name}
                        </Text>
                        <View style={tw`flex-row items-center gap-1.5 mt-0.5 flex-wrap`}>
                          <View style={tw.style('flex-row items-center gap-1 px-2 py-0.5 rounded', purposeOpt.bg)}>
                            <PurposeIcon size={12} color={purposeOpt.iconColor} />
                            <Text style={tw.style('text-[10px] font-bold', purposeOpt.text)}>{t(purposeOpt.labelKey)}</Text>
                          </View>
                          <Text style={tw`text-[11px] text-slate-400 font-medium`}>
                            {loan.tenureMonths} {t('loans.months')}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={tw.style('px-2 py-0.5 rounded-full flex-shrink-0', isOverdue ? 'bg-rose-600' : 'bg-emerald-600')}>
                      <Text style={tw`text-[9px] font-black uppercase text-white`}>
                        {isOverdue ? t('loans.overdue_badge') : t('loans.active_badge')}
                      </Text>
                    </View>
                  </View>

                  <View style={tw`flex-row gap-1.5 bg-slate-50 rounded-xl p-2 mb-2.5`}>
                    <View style={tw`flex-1 items-center`}>
                      <Text numberOfLines={1} style={tw`text-[9px] font-bold text-slate-400 text-center`}>{t('loans.balance_principal')}</Text>
                      <Text style={tw`text-xs font-black text-slate-900 text-center`}>₹{loan.principal}</Text>
                    </View>
                    <View style={tw`flex-1 items-center`}>
                      <Text numberOfLines={1} style={tw`text-[9px] font-bold text-slate-400 text-center`}>{t('loans.monthly_interest')}</Text>
                      <Text style={tw`text-xs font-black text-emerald-800 text-center`}>₹{monthlyInt}</Text>
                    </View>
                    <View style={tw`flex-1 items-center`}>
                      <Text numberOfLines={1} style={tw`text-[9px] font-bold text-slate-400 text-center`}>{t('loans.due_date')}</Text>
                      <Text numberOfLines={1} style={tw`text-[10px] font-bold text-slate-600 text-center`}>{loan.dueDate}</Text>
                    </View>
                  </View>

                  <View style={tw`flex-row items-center gap-2 pt-1`}>
                    <Pressable
                      onPress={() => {
                        playChime('tap');
                        setRepayModal({ loan, borrower, emi: suggestedEmi });
                        setRepayAmount(String(suggestedEmi));
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        tw.style(
                          'flex-1 min-w-0 min-h-[40px] rounded-xl flex-row items-center justify-center gap-1.5 shadow-sm px-2',
                          pressed ? 'bg-[#124933]' : 'bg-[#165A3E]'
                        ),
                        pressed ? { transform: [{ scale: 0.95 }] } : null
                      ]}
                    >
                      <HandCoins size={16} color="#FFFFFF" />
                      <Text numberOfLines={1} style={tw`flex-shrink text-white font-bold text-xs`}>
                        {t('meeting.take_emi')} (₹{suggestedEmi})
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleSendSms(loan)}
                      accessibilityRole="button"
                      accessibilityLabel="SMS"
                      style={({ pressed }) => tw.style(
                        'min-h-[40px] px-3 rounded-xl flex-row items-center justify-center gap-1 flex-shrink-0',
                        pressed ? 'bg-slate-200' : 'bg-slate-100'
                      )}
                    >
                      <Send size={14} color="#475569" />
                      <Text style={tw`text-slate-700 font-bold text-xs`}>SMS</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : null}

      {/* VIEW 2: NEW LOAN */}
      {activeView === 'new_loan' ? (
        <View style={tw`bg-white rounded-2xl p-4 border border-slate-200 shadow-sm gap-4`}>
          <View>
            <Text style={tw`text-xs font-black text-slate-800 uppercase tracking-wider mb-2`}>
              1. {t('loans.select_borrower')}
            </Text>
            <View style={tw`gap-2`}>
              {chunk(members, 2).map((row, ri) => (
                <View key={ri} style={tw`flex-row gap-2`}>
                  {row.map((m) => {
                    const isSelected = selectedBorrower?.id === m.id;
                    const hasOverdue = hasMemberOverdueLoan(m.id);
                    return (
                      <View key={m.id} style={tw`flex-1`}>
                        <MemberAvatar
                          name={m.name}
                          role={m.role}
                          avatarColor={m.avatarColor}
                          selected={isSelected}
                          status={hasOverdue ? 'overdue' : null}
                          onClick={() => { playChime('tap'); setSelectedBorrower(m); }}
                        />
                      </View>
                    );
                  })}
                  {row.length < 2 ? <View style={tw`flex-1`} /> : null}
                </View>
              ))}
            </View>
          </View>

          {selectedBorrower && eligibility ? (
            <View
              style={tw.style(
                'p-3 rounded-xl border flex-row items-center gap-2',
                eligibility.isEligible ? 'bg-emerald-50 border-emerald-300' : 'bg-rose-50 border-rose-300'
              )}
            >
              {eligibility.isEligible ? (
                <CheckCircle2 size={16} color="#059669" />
              ) : (
                <AlertTriangle size={16} color="#E11D48" />
              )}
              <Text style={tw.style('flex-shrink text-xs font-bold', eligibility.isEligible ? 'text-emerald-900' : 'text-rose-900')}>
                {eligibility.isEligible ? t('loans.eligibility_ok') : t('loans.eligibility_error')} (Max: ₹{eligibility.maxAmount})
              </Text>
            </View>
          ) : null}

          <View>
            <Text style={tw`text-xs font-black text-slate-800 uppercase tracking-wider mb-2`}>
              2. {t('loans.purpose')}
            </Text>
            <View style={tw`gap-2`}>
              {chunk(PURPOSE_OPTIONS, 2).map((row, ri) => (
                <View key={ri} style={tw`flex-row gap-2`}>
                  {row.map((opt) => {
                    const isSel = selectedPurpose === opt.id;
                    const Icon = opt.icon;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => { playChime('tap'); setSelectedPurpose(opt.id); }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSel }}
                        style={({ pressed }) => tw.style(
                          'flex-1 min-h-[46px] p-2.5 rounded-xl border flex-row items-center gap-2',
                          isSel ? 'border-[#165A3E] bg-emerald-50' : 'border-slate-200',
                          !isSel && (pressed ? 'bg-slate-50' : 'bg-white')
                        )}
                      >
                        <Icon size={16} color={isSel ? '#165A3E' : '#334155'} />
                        <Text numberOfLines={1} style={tw.style('flex-shrink text-xs font-semibold', isSel ? 'text-[#165A3E]' : 'text-slate-700')}>
                          {t(opt.labelKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          <View style={tw`flex-row gap-3`}>
            <View style={tw`flex-1`}>
              <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                3. {t('loans.tenure_months')}
              </Text>
              {/* <select> replacement: opens a small list picker */}
              <Pressable
                onPress={() => { playChime('tap'); setTenurePickerOpen(true); }}
                accessibilityRole="button"
                style={tw`w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white flex-row items-center justify-between gap-1`}
              >
                <Text numberOfLines={1} style={tw`flex-shrink font-bold text-xs text-slate-900`}>
                  {tenureMonths} {t('loans.months')}
                </Text>
                <ChevronDown size={16} color="#64748B" />
              </Pressable>
            </View>

            <View style={tw`flex-1`}>
              <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                4. {t('loans.loan_amount')} (₹)
              </Text>
              <TextInput
                keyboardType="number-pad"
                value={loanAmount}
                onChangeText={setLoanAmount}
                style={tw`w-full min-h-[46px] px-3 rounded-xl border border-slate-300 font-black text-sm text-slate-900 bg-white`}
              />
            </View>
          </View>

          <View style={tw`pt-2`}>
            <BigButton
              onClick={handleDisburseLoan}
              disabled={!selectedBorrower || !eligibility?.isEligible}
              icon={HandCoins}
            >
              {t('loans.new_loan')}
            </BigButton>
          </View>
        </View>
      ) : null}

      {/* Tenure picker (replaces the web <select>) */}
      <Modal
        transparent
        animationType="fade"
        visible={tenurePickerOpen}
        onRequestClose={() => setTenurePickerOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={tw`flex-1 bg-black/50 items-center justify-center p-6`} onPress={() => setTenurePickerOpen(false)}>
          <Pressable style={tw`w-full max-w-xs bg-white rounded-2xl p-2 shadow-xl`} onPress={() => {}}>
            <Text style={tw`text-xs font-bold text-slate-700 px-3 pt-2 pb-1`}>
              {t('loans.tenure_months')}
            </Text>
            {TENURE_OPTIONS.map((m) => {
              const isSel = tenureMonths === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => { playChime('tap'); setTenureMonths(Number(m)); setTenurePickerOpen(false); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSel }}
                  style={({ pressed }) => tw.style(
                    'min-h-[46px] px-3 rounded-xl flex-row items-center justify-between',
                    isSel ? 'bg-emerald-50' : pressed ? 'bg-slate-50' : 'bg-white'
                  )}
                >
                  <Text style={tw.style('text-sm', isSel ? 'font-black text-[#165A3E]' : 'font-bold text-slate-700')}>
                    {m} {t('loans.months')}
                  </Text>
                  {isSel ? <Check size={16} color="#165A3E" /> : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Repay Modal (bottom sheet) */}
      <Modal
        transparent
        animationType="fade"
        visible={!!repayModal}
        onRequestClose={() => setRepayModal(null)}
        statusBarTranslucent
      >
        <View style={tw`flex-1 justify-end bg-black/50`}>
          {repayModal ? (
            <View
              style={[
                tw`w-full max-w-md self-center bg-white rounded-t-3xl shadow-xl`,
                { maxHeight: '94%' }
              ]}
            >
              <ScrollView
                bounces={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[tw`p-5`, { paddingBottom: 20 + insets.bottom }]}
              >
                <View style={tw`flex-row items-center justify-between mb-3 gap-2`}>
                  <View style={tw`flex-shrink`}>
                    <Text style={tw`font-bold text-base text-slate-800`}>{repayModal.borrower?.name}</Text>
                    <Text style={tw`text-xs text-slate-500 font-semibold`}>{t('loans.loan_repayment')}: ₹{repayModal.emi}</Text>
                  </View>
                  <Pressable
                    onPress={() => setRepayModal(null)}
                    accessibilityRole="button"
                    style={tw`p-2`}
                  >
                    <Text style={tw`text-xs font-bold text-slate-400`}>{t('common.cancel')}</Text>
                  </Pressable>
                </View>

                <AmountKeypad
                  value={repayAmount}
                  onChange={setRepayAmount}
                  onConfirm={handleConfirmRepayment}
                  confirmLabel={t('loans.repay_modal_title')}
                />
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Triple Confirmation Modal */}
      <TripleConfirmationModal
        isOpen={tripleModal.isOpen}
        type={tripleModal.type}
        title={tripleModal.title}
        spokenMessage={tripleModal.spokenMessage}
        details={tripleModal.details}
        amount={tripleModal.amount}
        onClose={() => setTripleModal(prev => ({ ...prev, isOpen: false }))}
      />
    </View>
  );
}
