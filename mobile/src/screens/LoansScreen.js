import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  FlatList,
  Platform,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { subscribeMobileSyncChanges } from '../services/sync';
import { Plus, Clock, X, CheckCircle2, AlertCircle, QrCode } from 'lucide-react-native';
import {
  getDatabase,
  getGroupSummary,
  getLoansWithRemaining,
  disburseLoan,
  subscribeLocalDbMutations
} from '../services/db';
import { getMemberAccessContext } from '../services/memberIdentity';
import { calculateMonthlyInterest, evaluateLoanEligibility, generateRepaymentSchedule } from '../services/finance';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';
import QrReceiptModal from '../components/QrReceiptModal';

const GROUP_ID = 1;
const PURPOSE_KEYS = ['farming', 'livestock', 'shop', 'tools', 'school', 'other'];

const LoanCardItem = React.memo(({ item, t, onOpenReceipt }) => {
  const remaining = Number(item.remaining_principal ?? item.principal) || 0;
  const interest = calculateMonthlyInterest(remaining, item.interest_rate ?? 2);
  const monthlyEmi = generateRepaymentSchedule(
    remaining,
    item.interest_rate ?? 2,
    item.tenure_months || 4,
    item.disbursed_date
  )[0]?.totalDue || 0;
  const status = item.status || 'active';
  const badgeKey = status === 'overdue' ? 'loans.overdue_badge' : status === 'paid' || status === 'closed' ? 'loans.paid_badge' : 'loans.active_badge';

  return (
    <View style={styles.loanCard}>
      <View style={styles.cardTop}>
        <View style={styles.memberInfo}>
          <View style={[styles.avatar, { backgroundColor: item.avatar_color || '#165A3E' }]}>
            <Text style={styles.avatarText}>{item.borrower_name?.substring(0, 2)}</Text>
          </View>
          <View>
            <Text style={styles.borrowerName}>{item.borrower_name}</Text>
            <Text style={styles.tenureText}>{item.tenure_months} {t('loans.months')}</Text>
          </View>
        </View>

        <View style={styles.badge}>
          <Clock size={12} color="#165A3E" />
          <Text style={styles.badgeText}>{t(badgeKey)}</Text>
        </View>
      </View>

      <View style={styles.detailsRow}>
        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>{t('loans.balance_principal')}</Text>
          <Text style={styles.detailValue}>₹{remaining.toLocaleString('en-IN')}</Text>
        </View>

        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>
            {t('loans.monthly_interest')} ({item.interest_rate || 2}%)
          </Text>
          <Text style={styles.detailValue}>₹{interest}</Text>
        </View>

        <View style={styles.detailItem}>
          <Text style={styles.detailLabel}>{t('loans.emi_label')}</Text>
          <Text style={[styles.detailValue, { color: '#165A3E' }]}>₹{monthlyEmi}</Text>
        </View>
      </View>

      {onOpenReceipt ? (
        <TouchableOpacity
          style={styles.qrReceiptBtn}
          onPress={() => onOpenReceipt(item, remaining)}
        >
          <QrCode size={14} color={colors.primary} strokeWidth={2.5} />
          <Text style={styles.qrReceiptBtnText}>
            {t('receipt.qr_receipt_btn', { defaultValue: 'QR Receipt / Share PDF' })}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
});

export default function LoansScreen() {
  const { t } = useTranslation();
  const [loans, setLoans] = useState([]);
  const [members, setMembers] = useState([]);
  const [fundBalance, setFundBalance] = useState(0);
  const [interestRate, setInterestRate] = useState(2);
  const [maxLoanMultiple, setMaxLoanMultiple] = useState(3);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [groupName, setGroupName] = useState('सखीनिधि SHG');
  const [memberSavingsMap, setMemberSavingsMap] = useState({});
  const [qrReceipt, setQrReceipt] = useState(null);
  const [access, setAccess] = useState({ isMember: false, isPresident: false, selfMember: null });
  const [form, setForm] = useState({
    memberId: null,
    principal: '',
    tenureMonths: '4',
    purpose: 'farming'
  });

  const loadLoans = useCallback(async () => {
    try {
      const context = await getMemberAccessContext(GROUP_ID);
      setAccess(context);
      const allLoans = await getLoansWithRemaining(GROUP_ID);
      // Normal members only ever see their own borrowings.
      setLoans(
        context.isMember
          ? allLoans.filter((loan) => Number(loan.member_id) === Number(context.selfMemberId))
          : allLoans
      );
    } catch (e) {
      console.warn('Loans load error:', e);
    }
  }, []);

  const loadMembers = useCallback(async () => {
    try {
      const db = await getDatabase();
      const all = await db.getAllAsync(
        'SELECT * FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1 ORDER BY id ASC;',
        [GROUP_ID]
      );
      const savingRows = await db.getAllAsync('SELECT member_id, amount FROM savings WHERE COALESCE(reversed, 0) = 0;');
      const overdueRows = await db.getAllAsync(
        'SELECT member_id FROM loans WHERE group_id = ? AND status = ?;',
        [GROUP_ID, 'overdue']
      );
      const overdueMemberIds = new Set(overdueRows.map((loan) => String(loan.member_id)));
      const savingMap = {};
      savingRows.forEach((s) => {
        savingMap[s.member_id] = (savingMap[s.member_id] || 0) + (Number(s.amount) || 0);
      });
      setMembers(all.map((m) => ({
        ...m,
        total_savings: savingMap[m.id] || 0,
        has_overdue_loan: overdueMemberIds.has(String(m.id))
      })));
      setMemberSavingsMap(savingMap);
    } catch (e) {
      console.warn('Members load error:', e);
    }
  }, []);

  const loadFund = useCallback(async () => {
    try {
      const summary = await getGroupSummary(GROUP_ID);
      setFundBalance(Number(summary.fundBalance) || 0);
      setGroupName(summary.group?.name || 'सखीनिधि SHG');
      setInterestRate(Number(summary.group?.interest_rate ?? 2));
      setMaxLoanMultiple(Number(summary.group?.max_loan_multiple ?? 3));
    } catch (e) {
      console.warn('Fund load error:', e);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    loadLoans();
    loadMembers();
    loadFund();
  }, [loadFund, loadLoans, loadMembers]));
  useEffect(() => {
    const refresh = () => {
      loadLoans();
      loadMembers();
      loadFund();
    };
    const unsubSync = subscribeMobileSyncChanges(refresh);
    const unsubLocal = subscribeLocalDbMutations(refresh);
    return () => {
      unsubSync();
      unsubLocal();
    };
  }, [loadFund, loadLoans, loadMembers]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === form.memberId) || null,
    [form.memberId, members]
  );

  const eligibility = selectedMember
    ? evaluateLoanEligibility(
        selectedMember.total_savings,
        maxLoanMultiple,
        selectedMember.has_overdue_loan
      )
    : null;
  const maxEligible = eligibility?.maxAmount || 0;
  const principalValue = Number(form.principal) || 0;
  const amountValid = Boolean(
    eligibility?.isEligible &&
    Number.isSafeInteger(principalValue) &&
    principalValue > 0 &&
    principalValue <= maxEligible &&
    principalValue <= fundBalance
  );
  const repaymentPreview = amountValid
    ? generateRepaymentSchedule(principalValue, interestRate, Number(form.tenureMonths))
    : [];

  const resetForm = () => {
    setForm({ memberId: null, principal: '', tenureMonths: '4', purpose: 'farming' });
  };

  const openForm = () => {
    if (access.isMember) {
      Alert.alert(t('loans.members_cannot_lend', {
        defaultValue: 'Only the President, Treasurer, or Sachiv can record a new loan.'
      }));
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    resetForm();
    setShowForm(true);
  };

  const handleDisburseLoan = async () => {
    const memberId = form.memberId;
    const principal = Number(form.principal);
    const tenureMonths = Math.max(1, Math.round(Number(form.tenureMonths) || 4));

    if (!memberId) {
      Alert.alert(t('loans.no_eligible_members'));
      return;
    }
    if (!Number.isSafeInteger(principal) || principal <= 0) {
      Alert.alert(t('loans.invalid_amount_error'));
      return;
    }
    if (principal > maxEligible) {
      Alert.alert(
        t('loans.max_limit_error', { amount: maxEligible }),
        t('loans.eligibility_error')
      );
      return;
    }
    if (principal > fundBalance) {
      Alert.alert(
        t('loans.insufficient_fund_error', { balance: fundBalance }),
        t('loans.insufficient_fund_details', { available: fundBalance })
      );
      return;
    }

    setSaving(true);
    try {
      await disburseLoan({
        group_id: GROUP_ID,
        member_id: memberId,
        principal,
        tenure_months: tenureMonths,
        purpose: form.purpose
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowForm(false);
      resetForm();
      await Promise.all([loadLoans(), loadFund()]);
      Alert.alert(t('loans.disburse_success'));
    } catch (error) {
      Alert.alert(t('loans.issue_error'), error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenLoanReceipt = useCallback((item, remaining) => {
    setQrReceipt({
      groupName,
      memberName: item.borrower_name || 'Member',
      role: 'सदस्य',
      type: 'repayment_receipt',
      amount: Number(item.principal) || 0,
      totalSavings: memberSavingsMap[item.member_id] || 0,
      loanBalance: remaining,
      date: item.disbursed_date || new Date().toISOString().slice(0, 10),
      ckycVerified: false
    });
  }, [groupName, memberSavingsMap]);

  const keyExtractor = useCallback((item) => String(item.id), []);
  const renderItem = useCallback(
    ({ item }) => <LoanCardItem item={item} t={t} onOpenReceipt={handleOpenLoanReceipt} />,
    [handleOpenLoanReceipt, t]
  );
  const getItemLayout = useCallback((data, index) => ({
    length: 142,
    offset: 142 * index,
    index
  }), []);

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        data={loans}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        maxToRenderPerBatch={10}
        initialNumToRender={8}
        getItemLayout={getItemLayout}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {access.isMember
                  ? t('loans.my_loans', { defaultValue: 'My loans' })
                  : t('loans.active_loans')}
              </Text>
              <Text style={styles.sub}>
                {access.isMember
                  ? `${t('loans.balance_principal')}: ₹${loans
                      .reduce((sum, loan) => sum + (Number(loan.remaining_principal ?? loan.principal) || 0), 0)
                      .toLocaleString('en-IN')}`
                  : `${t('home.group_balance')}: ₹${fundBalance.toLocaleString('en-IN')}`}
              </Text>
            </View>

            {access.isMember ? null : (
              <TouchableOpacity style={styles.addBtn} onPress={openForm}>
                <Plus size={16} color="#FFFFFF" strokeWidth={3} />
                <Text style={styles.addBtnText}>{t('loans.new_loan')}</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('meeting.no_active_loans')}</Text>
          </View>
        }
      />

      <Modal
        visible={showForm}
        transparent
        animationType="slide"
        onRequestClose={() => setShowForm(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalSheet}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('loans.give_new_loan')}</Text>
              <TouchableOpacity onPress={() => setShowForm(false)} hitSlop={8}>
                <X size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>{t('loans.select_borrower')}</Text>
            {members.length === 0 ? (
              <Text style={styles.helperText}>{t('loans.no_eligible_members')}</Text>
            ) : (
              <View style={styles.memberChips}>
                {members.map((m) => {
                  const active = form.memberId === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => setForm((p) => ({ ...p, memberId: m.id }))}
                      style={[styles.memberChip, active && styles.memberChipActive]}
                    >
                      <Text style={[styles.memberChipText, active && styles.memberChipTextActive]}>
                        {`${m.name} (₹${m.total_savings})`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <Text style={styles.inputLabel}>{t('loans.loan_amount')}</Text>
            <TextInput
              style={styles.input}
              value={form.principal}
              onChangeText={(v) => setForm((p) => ({ ...p, principal: v.replace(/[^0-9]/g, '') }))}
              placeholder="5000"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
            />

            {selectedMember ? (
              <View style={styles.eligibilityRow}>
                {amountValid ? (
                  <CheckCircle2 size={14} color="#059669" />
                ) : (
                  <AlertCircle size={14} color="#DC2626" />
                )}
                <Text style={[styles.helperText, { color: amountValid ? '#059669' : '#DC2626', flex: 1, flexShrink: 1 }]}>
                  {t('loans.max_allowed')}: ₹{maxEligible.toLocaleString('en-IN')}
                  {'  •  '}
                  {t('loans.savings_badge', {
                    amount: Number(selectedMember.total_savings || 0).toLocaleString('en-IN')
                  })}
                </Text>
              </View>
            ) : null}
              {selectedMember?.has_overdue_loan ? (
                <Text style={[styles.helperText, { color: '#DC2626', marginTop: 6 }]}>
                  {t('loans.eligibility_error')}
                </Text>
              ) : null}

            <Text style={styles.inputLabel}>{t('loans.tenure_months')}</Text>
            <View style={styles.tenureRow}>
              {[2, 4, 6, 12].map((months) => {
                const active = Number(form.tenureMonths) === months;
                return (
                  <TouchableOpacity
                    key={months}
                    onPress={() => setForm((p) => ({ ...p, tenureMonths: String(months) }))}
                    style={[styles.tenureChip, active && styles.tenureChipActive]}
                  >
                    <Text style={[styles.tenureChipText, active && styles.tenureChipTextActive]}>
                      {months} {t('loans.months')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.inputLabel}>{t('loans.purpose')}</Text>
            <View style={styles.purposeChips}>
              {PURPOSE_KEYS.map((key) => {
                const active = form.purpose === key;
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setForm((p) => ({ ...p, purpose: key }))}
                    style={[styles.purposeChip, active && styles.purposeChipActive]}
                  >
                    <Text style={[styles.purposeChipText, active && styles.purposeChipTextActive]}>
                      {t(`loans.${key}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.schedulePreview}>
              <Text style={styles.previewLabel}>
                {t('loans.schedule_estimate', { defaultValue: 'Repayment estimate' })}
              </Text>
              {repaymentPreview.length > 0 ? (
                <>
                  <Text style={styles.previewValue}>
                    {t('loans.first_installment', { defaultValue: 'First installment' })}: ₹{repaymentPreview[0].totalDue.toLocaleString('en-IN')}
                  </Text>
                  <Text style={styles.previewHint}>
                    {t('loans.reducing_balance_hint', { defaultValue: 'Monthly interest on reducing principal; estimate only.' })}
                  </Text>
                </>
              ) : (
                <Text style={styles.previewHint}>
                  {selectedMember?.has_overdue_loan
                    ? t('loans.eligibility_error')
                    : principalValue > fundBalance
                      ? t('loans.insufficient_fund_error', { balance: fundBalance })
                      : t('loans.enter_amount_hint', { defaultValue: 'Enter an amount within the savings limit and available group fund.' })}
                </Text>
              )}
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, (!amountValid || saving) && { opacity: 0.6 }]}
              onPress={handleDisburseLoan}
              disabled={!amountValid || saving}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{t('loans.give_new_loan')}</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      <QrReceiptModal
        visible={Boolean(qrReceipt)}
        onClose={() => setQrReceipt(null)}
        receiptData={qrReceipt}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 100 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16
  },
  title: { fontSize: 18, fontWeight: '900', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textMuted, fontWeight: '600', marginTop: 2 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    gap: 4
  },
  addBtnText: { color: colors.white, fontSize: 12, fontWeight: '800' },
  loanCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14
  },
  memberInfo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  borrowerName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  tenureText: { fontSize: 11, color: '#64748B', marginTop: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySurface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.primary },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9'
  },
  detailItem: { alignItems: 'flex-start' },
  detailLabel: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  detailValue: { fontSize: 15, fontWeight: '900', color: '#0F172A', marginTop: 2 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    padding: 40,
    borderRadius: 24,
    alignItems: 'center'
  },
  emptyText: { fontSize: 13, color: '#94A3B8', fontWeight: '600', textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end'
  },
  modalScroll: { maxHeight: '90%' },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 36
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  modalTitle: { fontSize: 17, fontWeight: '900', color: '#0F172A', flex: 1 },
  inputLabel: { fontSize: 12, fontWeight: '800', color: '#475569', marginBottom: 6, marginTop: 12 },
  input: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC'
  },
  helperText: { fontSize: 11, color: '#64748B', fontWeight: '600', flexShrink: 1 },
  schedulePreview: {
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  previewLabel: { fontSize: 11, fontWeight: '800', color: '#475569' },
  previewValue: { fontSize: 14, fontWeight: '900', color: colors.primary, marginTop: 4 },
  previewHint: { fontSize: 10, fontWeight: '600', color: '#64748B', marginTop: 3 },
  eligibilityRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  memberChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberChip: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#F8FAFC'
  },
  memberChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  memberChipText: { fontSize: 12, fontWeight: '800', color: '#475569' },
  memberChipTextActive: { color: colors.primary },
  tenureRow: { flexDirection: 'row', gap: 8 },
  tenureChip: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: '#F8FAFC'
  },
  tenureChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  tenureChipText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  tenureChipTextActive: { color: colors.primary },
  purposeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  purposeChip: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#F8FAFC'
  },
  purposeChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySurface },
  purposeChipText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  purposeChipTextActive: { color: colors.primary },
  saveBtn: {
    marginTop: 20,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center'
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  qrReceiptBtn: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  qrReceiptBtnText: { fontSize: 12, fontWeight: '800', color: '#065F46' }
});
