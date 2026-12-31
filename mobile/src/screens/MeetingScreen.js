import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  Platform,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { speakHindi } from '../services/permissions';
import { subscribeMobileSyncChanges, syncMobileWithCloud } from '../services/sync';
import {
  Lock,
  ArrowRight,
  ArrowLeft,
  Mic,
  QrCode,
  X
} from 'lucide-react-native';
import { getDatabase, getGroupSummary, getLoansWithRemaining, lockMeetingAtomic, isMemberStrictlyVerified, subscribeLocalDbMutations } from '../services/db';
import { getMemberAccessContext } from '../services/memberIdentity';
import { listenForVoiceCommand } from '../services/voice';
import { calculateAccruedInterestDue } from '../services/finance';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';
import QrReceiptModal from '../components/QrReceiptModal';

const GROUP_ID = 1;
const DEFAULT_SAVING = 100;

// Memoized Attendance Card (Step 1)
const AttendanceMemberCard = React.memo(({ item, isPresent, onToggle, labels }) => (
  <TouchableOpacity
    activeOpacity={0.8}
    onPress={() => onToggle(item.id)}
    style={[styles.memberCard, isPresent ? styles.presentCard : styles.absentCard]}
  >
    <View style={[styles.avatar, { backgroundColor: item.avatar_color || '#165A3E' }]}>
      <Text style={styles.avatarText}>{item.name?.substring(0, 2)}</Text>
    </View>
    <Text style={styles.memberName} numberOfLines={1}>{item.name}</Text>
    <Text style={[styles.statusText, { color: isPresent ? '#065F46' : '#991B1B' }]}>
      {isPresent ? labels.present : labels.absent}
    </Text>
  </TouchableOpacity>
));

// Memoized Savings Card (Step 2) with per-member editable amount
const SavingsMemberCard = React.memo(({ item, isPresent, amount, onChangeAmount, onFocusAmount }) => (
  <View style={[styles.memberCard, !isPresent && { opacity: 0.4 }]}>
    <View style={[styles.avatar, { backgroundColor: item.avatar_color || '#165A3E' }]}>
      <Text style={styles.avatarText}>{item.name?.substring(0, 2)}</Text>
    </View>
    <Text style={styles.memberName} numberOfLines={1}>{item.name}</Text>
    <View style={styles.amountInputWrap}>
      <Text style={styles.rupeeSign}>₹</Text>
      <TextInput
        style={styles.amountInput}
        value={String(isPresent ? amount : 0)}
        onChangeText={(v) => onChangeAmount(item.id, v)}
        onFocus={() => onFocusAmount(item.id)}
        keyboardType="number-pad"
        editable={isPresent}
        maxLength={6}
        selectTextOnFocus
      />
    </View>
  </View>
));

// Memoized Loan Repayment Card (Step 3)
const LoanRepaymentCard = React.memo(({ item, isPaid, suggested, onRepay, labels }) => (
  <View style={styles.loanCard}>
    <View style={{ flex: 1, marginRight: 10 }}>
      <Text style={styles.loanBorrower} numberOfLines={1} ellipsizeMode="tail">
        {item.borrower_name}
      </Text>
      <Text style={styles.loanDetails} numberOfLines={2} ellipsizeMode="tail">
        {labels.principal}: ₹{Number(item.remaining_principal ?? item.principal).toLocaleString('en-IN')} • {labels.interest} {item.interest_rate || 2}%
      </Text>
    </View>
    <TouchableOpacity
      style={styles.emiBtn}
      onPress={() => onRepay(item.id, isPaid ? 0 : suggested)}
    >
      <Text style={styles.emiBtnText} numberOfLines={1} adjustsFontSizeToFit>
        {isPaid ? `₹${suggested.toLocaleString('en-IN')} ✓` : `${labels.takeEmi} (₹${suggested.toLocaleString('en-IN')})`}
      </Text>
    </TouchableOpacity>
  </View>
));

export default function MeetingScreen({ navigation }) {
  const { t, i18n } = useTranslation();
  const [currentStep, setCurrentStep] = useState(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(1);
  const [members, setMembers] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [savings, setSavings] = useState({});
  const [activeLoans, setActiveLoans] = useState([]);
  const [repaymentHistory, setRepaymentHistory] = useState([]);
  const [repayments, setRepayments] = useState({});
  const [currentFundBalance, setCurrentFundBalance] = useState(0);
  const [listening, setListening] = useState(false);
  const [pendingLockConfirmation, setPendingLockConfirmation] = useState(false);
  const [access, setAccess] = useState({ isMember: false, selfMember: null });
  const [memberHistory, setMemberHistory] = useState({ attendance: [], savings: [] });
  const [receiptPickerMembers, setReceiptPickerMembers] = useState([]);
  const [showReceiptPicker, setShowReceiptPicker] = useState(false);
  const [selectedQrReceipt, setSelectedQrReceipt] = useState(null);
  const [groupName, setGroupName] = useState('सखीनिधि SHG');
  const lastSavingMemberRef = useRef(null);
  const lockInFlightRef = useRef(false);

  const loadData = useCallback(async () => {
    const db = await getDatabase();
    const context = await getMemberAccessContext(GROUP_ID);
    setAccess(context);
    if (context.isMember) {
      // Normal members get a read-only personal history, never the
      // group-wide attendance/savings recording wizard.
      if (!context.selfMember) {
        setMemberHistory({ attendance: [], savings: [] });
        return;
      }
      const memberId = context.selfMember.id;
      const ownAttendance = await db.getAllAsync(
        `SELECT a.id, a.status, a.date, m.meeting_number, m.date AS meeting_date
         FROM attendance a JOIN meetings m ON m.id = a.meeting_id
         WHERE a.member_id = ? ORDER BY m.date DESC;`,
        [memberId]
      );
      const ownSavings = await db.getAllAsync(
        `SELECT s.id, s.amount, s.date, m.meeting_number, m.date AS meeting_date
         FROM savings s LEFT JOIN meetings m ON m.id = s.meeting_id
         WHERE s.member_id = ? ORDER BY s.date DESC;`,
        [memberId]
      );
      setMemberHistory({ attendance: ownAttendance, savings: ownSavings });
      return;
    }
    const allMembers = await db.getAllAsync(
      'SELECT * FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1 ORDER BY id ASC;',
      [GROUP_ID]
    );
    const loans = await getLoansWithRemaining(GROUP_ID);
    const allRepayments = await db.getAllAsync('SELECT * FROM repayments;');
    const summary = await getGroupSummary(GROUP_ID);
    const initialAtt = {};
    const initialSav = {};
    allMembers.forEach((m) => {
      initialAtt[m.id] = 'present';
      initialSav[m.id] = String(DEFAULT_SAVING);
    });
    setMembers(allMembers);
    setActiveLoans(loans.filter((l) => l.status === 'active' || l.status === 'overdue'));
    setRepaymentHistory(allRepayments);
    setCurrentFundBalance(Number(summary.fundBalance) || 0);
    setAttendance(initialAtt);
    setSavings(initialSav);
  }, []);

  useFocusEffect(useCallback(() => {
    setCurrentStep(1);
    setMaxUnlockedStep(1);
    setPendingLockConfirmation(false);
    setRepayments({});
    loadData().catch((e) => console.warn('Meeting init error:', e));
  }, [loadData]));
  useEffect(() => {
    if (currentStep > 1) return undefined;
    const unsubSync = subscribeMobileSyncChanges(loadData);
    const unsubLocal = subscribeLocalDbMutations(loadData);
    return () => {
      unsubSync();
      unsubLocal();
    };
  }, [currentStep, loadData]);

  const handleToggleAttendance = useCallback((memberId) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAttendance((prev) => ({
      ...prev,
      [memberId]: prev[memberId] === 'present' ? 'absent' : 'present'
    }));
  }, []);

  const handleAmountChange = useCallback((memberId, rawValue) => {
    const cleaned = String(rawValue).replace(/[^0-9]/g, '');
    setSavings((prev) => ({ ...prev, [memberId]: cleaned }));
  }, []);

  const handleFocusAmount = useCallback((memberId) => {
    lastSavingMemberRef.current = memberId;
  }, []);

  const handleRepay = useCallback((loanId, amount) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRepayments((prev) => {
      const next = { ...prev };
      if (amount > 0) next[loanId] = amount;
      else delete next[loanId];
      return next;
    });
  }, []);

  const handleNextStep = useCallback((targetStep) => {
    if (targetStep < 1 || targetStep > 4) return;
    if (targetStep <= currentStep) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setCurrentStep(targetStep);
      return;
    }
    if (targetStep > maxUnlockedStep && targetStep > currentStep + 1) {
      Alert.alert(
        t('meeting.step_locked_title', { defaultValue: 'Complete Previous Step' }),
        t('meeting.step_locked_desc', {
          defaultValue: 'Please complete the current step before moving ahead.'
        })
      );
      return;
    }
    if (targetStep > 1) {
      const hasPresent = Object.values(attendance).some((status) => status === 'present');
      if (!hasPresent || members.length === 0) {
        Alert.alert(
          t('meeting.step_attendance', { defaultValue: 'Attendance' }),
          t('meeting.attendance_hint', { defaultValue: 'Mark at least one member present before continuing.' })
        );
        return;
      }
    }
    if (targetStep > 2) {
      const presentIds = members
        .filter((m) => attendance[m.id] === 'present')
        .map((m) => m.id);
      const allValid = presentIds.every((id) => {
        const raw = savings[id];
        return raw !== undefined && raw !== '' && Number(raw) >= 0;
      });
      const stepTotalSavings = presentIds.reduce((sum, id) => sum + (Number(savings[id]) || 0), 0);
      if (!allValid || stepTotalSavings <= 0) {
        Alert.alert(
          t('meeting.step_savings', { defaultValue: 'Savings' }),
          t('meeting.savings_required_hint', {
            defaultValue: 'Enter savings amounts for present members before moving to the next step.'
          })
        );
        return;
      }
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMaxUnlockedStep((prev) => Math.max(prev, targetStep));
    setCurrentStep(targetStep);
  }, [attendance, currentStep, maxUnlockedStep, members, savings, t]);

  const openPostMeetingReceipts = useCallback(async (committedSavingsMap) => {
    try {
      const db = await getDatabase();
      const [gRows, allSav, allLoans] = await Promise.all([
        db.getAllAsync('SELECT name FROM groups WHERE id = ? LIMIT 1;', [GROUP_ID]),
        db.getAllAsync('SELECT member_id, amount, reversed FROM savings;', []),
        getLoansWithRemaining(GROUP_ID)
      ]);
      setGroupName(gRows[0]?.name || 'सखीनिधि SHG');
      const savByMember = {};
      allSav.filter((s) => !s.reversed).forEach((s) => {
        savByMember[s.member_id] = (savByMember[s.member_id] || 0) + (Number(s.amount) || 0);
      });
      const loanByMember = {};
      allLoans.filter((l) => l.status === 'active' || l.status === 'overdue').forEach((l) => {
        loanByMember[l.member_id] = (loanByMember[l.member_id] || 0) + (Number(l.remaining_principal ?? l.principal) || 0);
      });
      const list = members.map((m) => ({
        ...m,
        receiptAmount: Number(committedSavingsMap?.[m.id]) || 0,
        totalSavings: savByMember[m.id] || 0,
        loanBalance: loanByMember[m.id] || 0,
        ckycVerified: isMemberStrictlyVerified(m)
      }));
      setReceiptPickerMembers(list);
      setShowReceiptPicker(true);
    } catch (e) {
      console.warn('Receipt load error:', e);
    }
  }, [members]);

  const commitMeeting = useCallback(async () => {
    if (lockInFlightRef.current) return;
    if (!Object.values(attendance).some((status) => status === 'present')) {
      Alert.alert(t('meeting.attendance_hint'));
      return;
    }

    lockInFlightRef.current = true;
    try {
      const snapshotSavings = { ...savings };
      const result = await lockMeetingAtomic({
        groupId: GROUP_ID,
        attendanceMap: attendance,
        savingsMap: savings,
        repaymentsMap: repayments
      });
      setPendingLockConfirmation(false);
      setCurrentStep(1);
      setMaxUnlockedStep(1);
      setRepayments({});
      await loadData();
      syncMobileWithCloud().catch(() => {});
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      speakHindi(t('meeting.meeting_completed'), { lang: i18n.language });
      Alert.alert(
        t('common.done'),
        t('meeting.meeting_completed'),
        [
          {
            text: t('receipt.share_receipts', { defaultValue: 'QR Receipts' }),
            onPress: () => {
              loadData();
              openPostMeetingReceipts(snapshotSavings);
            }
          },
          {
            text: t('common.done'),
            onPress: () => {
              navigation.navigate('HomeTab');
              loadData();
            }
          }
        ]
      );
      return result;
    } catch (error) {
      Alert.alert(t('meeting.save_error'), error.message);
    } finally {
      lockInFlightRef.current = false;
    }
  }, [attendance, i18n.language, loadData, navigation, openPostMeetingReceipts, repayments, savings, t]);

  const applyVoiceCommand = useCallback((command) => {
    if (!command || command.type === 'UNKNOWN') {
      Alert.alert(t('voice.not_understood'));
      return;
    }

    if (command.spokenFeedback) {
      speakHindi(command.spokenFeedback, { lang: i18n.language });
    }

    switch (command.type) {
      case 'CONFIRM':
        if (pendingLockConfirmation) commitMeeting();
        break;
      case 'CANCEL':
        setPendingLockConfirmation(false);
        break;
      case 'ALL_PRESENT': {
        setAttendance((prev) => {
          const next = { ...prev };
          members.forEach((m) => { next[m.id] = 'present'; });
          return next;
        });
        break;
      }
      case 'MEMBER_ATTENDANCE': {
        if (command.member?.id) {
          setAttendance((prev) => ({ ...prev, [command.member.id]: command.status }));
        }
        break;
      }
      case 'SET_ALL_SAVINGS': {
        if (command.amount > 0) {
          setSavings((prev) => {
            const next = { ...prev };
            members.forEach((m) => {
              if (attendance[m.id] === 'present') {
                next[m.id] = String(command.amount);
              }
            });
            return next;
          });
          setMaxUnlockedStep((prev) => Math.max(prev, 2));
          setCurrentStep(2);
        }
        break;
      }
      case 'RECORD_SAVING':
      case 'ADD_MONEY': {
        const memberId = command.member?.id || lastSavingMemberRef.current;
        if (memberId && command.amount > 0) {
          setSavings((prev) => ({ ...prev, [memberId]: String(command.amount) }));
          setMaxUnlockedStep((prev) => Math.max(prev, 2));
          setCurrentStep(2);
        } else if (command.amount > 0) {
          Alert.alert(t('meeting.voice_hint_savings'));
        }
        break;
      }
      case 'AMOUNT_ONLY': {
        const memberId = lastSavingMemberRef.current;
        if (memberId && command.amount > 0) {
          setSavings((prev) => ({ ...prev, [memberId]: String(command.amount) }));
        } else {
          Alert.alert(t('meeting.voice_hint_savings'));
        }
        break;
      }
      case 'NEXT_STEP':
        handleNextStep(Math.min(4, currentStep + 1));
        break;
      case 'PREV_STEP':
        handleNextStep(Math.max(1, currentStep - 1));
        break;
      case 'LOCK_MEETING':
        setCurrentStep(4);
        setPendingLockConfirmation(true);
        break;
      case 'NAVIGATE':
        if (command.tabName) navigation.navigate(command.tabName, command.params || {});
        break;
      default:
        break;
    }
  }, [attendance, commitMeeting, currentStep, handleNextStep, i18n.language, members, navigation, pendingLockConfirmation, t]);

  const handleVoice = useCallback(async () => {
    if (listening) return;
    setListening(true);
    try {
      const result = await listenForVoiceCommand({
        lang: i18n.language || 'hi',
        members,
        context: 'meeting',
        onResult: (res) => applyVoiceCommand(res.command)
      });
      if (!result?.ok && result?.fallbackRequired) {
        Alert.alert(t('voice.stt_unavailable_hint'));
      }
    } catch {
      Alert.alert(t('voice.mic_error'));
    } finally {
      setListening(false);
    }
  }, [applyVoiceCommand, i18n.language, listening, members, t]);

  const handleLockMeeting = useCallback(() => {
    if (lockInFlightRef.current) return;
    const presentCount = Object.values(attendance).filter((s) => s === 'present').length;
    if (presentCount === 0) {
      Alert.alert(t('meeting.attendance_hint'));
      return;
    }
    setPendingLockConfirmation(true);
  }, [attendance, t]);

  const presentCount = Object.values(attendance).filter((s) => s === 'present').length;
  const totalSavings = Object.entries(savings)
    .filter(([mId]) => attendance[mId] === 'present')
    .reduce((sum, [, amt]) => sum + Number(amt || 0), 0);
  const totalRepayments = Object.values(repayments).reduce((sum, amt) => sum + Number(amt || 0), 0);
  const projectedFundBalance = currentFundBalance + totalSavings + totalRepayments;

  const labels = useMemo(() => ({
    present: t('meeting.mark_present'),
    absent: t('meeting.mark_absent'),
    principal: t('loans.balance_principal'),
    interest: t('loans.monthly_interest'),
    takeEmi: t('meeting.take_emi')
  }), [t]);

  const renderAttendanceItem = useCallback(({ item }) => (
    <AttendanceMemberCard
      item={item}
      isPresent={attendance[item.id] === 'present'}
      onToggle={handleToggleAttendance}
      labels={labels}
    />
  ), [attendance, handleToggleAttendance, labels]);

  const renderSavingsItem = useCallback(({ item }) => (
    <SavingsMemberCard
      item={item}
      isPresent={attendance[item.id] === 'present'}
      amount={savings[item.id] ?? DEFAULT_SAVING}
      onChangeAmount={handleAmountChange}
      onFocusAmount={handleFocusAmount}
    />
  ), [attendance, handleAmountChange, handleFocusAmount, savings]);

  const renderRepaymentItem = useCallback(({ item }) => {
    const remaining = Number(item.remaining_principal ?? item.principal) || 0;
    const loanRepayments = repaymentHistory.filter((repayment) => Number(repayment.loan_id) === Number(item.id));
    const interest = calculateAccruedInterestDue(item, loanRepayments);
    const tenureMonths = Math.max(1, Number(item.tenure_months) || 4);
    const suggested = Math.min(remaining, Math.round(remaining / tenureMonths) + interest);
    return (
      <LoanRepaymentCard
        item={item}
        isPaid={Boolean(repayments[item.id])}
        suggested={suggested}
        onRepay={handleRepay}
        labels={labels}
      />
    );
  }, [handleRepay, labels, repaymentHistory, repayments]);

  const memberKeyExtractor = useCallback((item) => String(item.id), []);
  const loanKeyExtractor = useCallback((item) => String(item.id), []);

  const getGridItemLayout = useCallback((data, index) => ({
    length: 118,
    offset: 118 * Math.floor(index / 3),
    index
  }), []);

  const getLoanItemLayout = useCallback((data, index) => ({
    length: 88,
    offset: 88 * index,
    index
  }), []);

  const VoiceButton = (
    <TouchableOpacity
      style={[styles.voiceBtn, listening && styles.voiceBtnActive]}
      onPress={handleVoice}
      accessibilityLabel={t('meeting.voice_action')}
    >
      <Mic size={16} color={listening ? '#FFFFFF' : '#165A3E'} />
      <Text style={[styles.voiceBtnText, listening && { color: '#FFFFFF' }]}>
        {listening ? t('meeting.listening') : t('meeting.voice_action')}
      </Text>
    </TouchableOpacity>
  );

  if (access.isMember) {
    const ownSavingsTotal = memberHistory.savings.reduce(
      (sum, entry) => sum + (Number(entry.amount) || 0),
      0
    );
    const presentCount = memberHistory.attendance.filter(
      (entry) => entry.status === 'present'
    ).length;
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.stepTitle}>
          {t('meeting.my_history', { defaultValue: 'My attendance & savings' })}
        </Text>
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('ckyc.full_name')}</Text>
            <Text style={styles.summaryValue}>{access.selfMember?.name || '—'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('home.my_savings', { defaultValue: 'My savings' })}</Text>
            <Text style={styles.summaryValue}>₹{ownSavingsTotal.toLocaleString('en-IN')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{t('meeting.step_attendance')}</Text>
            <Text style={styles.summaryValue}>
              {presentCount} / {memberHistory.attendance.length}
            </Text>
          </View>
        </View>

        <Text style={styles.listTitle}>
          {t('meeting.step_attendance', { defaultValue: 'Attendance' })}
        </Text>
        {memberHistory.attendance.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('meeting.no_records', { defaultValue: 'No records yet.' })}</Text>
          </View>
        ) : memberHistory.attendance.map((entry) => (
          <View key={`att-${entry.id}`} style={styles.loanCard}>
            <View>
              <Text style={styles.loanBorrower}>
                #{entry.meeting_number} · {entry.meeting_date || entry.date || '—'}
              </Text>
            </View>
            <Text style={[
              styles.statusText,
              { color: entry.status === 'present' ? '#065F46' : '#991B1B' }
            ]}>
              {entry.status === 'present'
                ? t('meeting.mark_present', { defaultValue: 'Present' })
                : t('meeting.mark_absent', { defaultValue: 'Absent' })}
            </Text>
          </View>
        ))}

        <Text style={[styles.listTitle, { marginTop: 14 }]}>
          {t('meeting.step_savings', { defaultValue: 'Savings' })}
        </Text>
        {memberHistory.savings.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('meeting.no_records', { defaultValue: 'No records yet.' })}</Text>
          </View>
        ) : memberHistory.savings.map((entry) => (
          <View key={`sav-${entry.id}`} style={styles.loanCard}>
            <Text style={styles.loanBorrower}>
              {entry.date || entry.meeting_date || '—'}
            </Text>
            <Text style={styles.summaryValue}>₹{(Number(entry.amount) || 0).toLocaleString('en-IN')}</Text>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      {/* 4-Step Sticky Indicator Bar */}
      <View style={styles.stepBarContainer}>
        <View style={styles.stepBar}>
          {[
            { step: 1, label: t('meeting.step_attendance') },
            { step: 2, label: t('meeting.step_savings') },
            { step: 3, label: t('meeting.step_repayments') },
            { step: 4, label: t('meeting.step_summary') }
          ].map((item) => {
            const isLocked = item.step > maxUnlockedStep && item.step > currentStep + 1;
            return (
              <TouchableOpacity
                key={item.step}
                onPress={() => handleNextStep(item.step)}
                style={[
                  styles.stepItem,
                  currentStep === item.step && styles.stepItemActive,
                  isLocked && { opacity: 0.45 }
                ]}
              >
                <Text style={[styles.stepText, currentStep === item.step && styles.stepTextActive]}>
                  {item.step}. {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* STEP 1: ATTENDANCE */}
      {currentStep === 1 && (
        <View style={styles.stepBody}>
          <FlatList
            key="step1-grid"
            style={{ flex: 1 }}
            data={members}
            numColumns={3}
            keyExtractor={memberKeyExtractor}
            renderItem={renderAttendanceItem}
            extraData={attendance}
            windowSize={5}
            maxToRenderPerBatch={12}
            initialNumToRender={12}
            removeClippedSubviews={Platform.OS === 'android'}
            getItemLayout={getGridItemLayout}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.stepListContent}
            columnWrapperStyle={styles.gridColumnWrapper}
            ListHeaderComponent={
              <View>
                <View style={styles.headerRow}>
                  <Text style={styles.stepTitle}>{t('meeting.step_attendance')}</Text>
                  <Text style={styles.presentBadge}>
                    {presentCount} / {members.length} {t('meeting.members_count')}
                  </Text>
                </View>
                <View style={styles.voiceRow}>
                  {VoiceButton}
                  <Text style={styles.voiceHint}>{t('meeting.voice_hint_attendance')}</Text>
                </View>
              </View>
            }
          />
          <View style={styles.stickyFooter}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => handleNextStep(2)}>
              <Text style={styles.primaryBtnText}>{t('meeting.next_savings')}</Text>
              <ArrowRight size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* STEP 2: SAVINGS */}
      {currentStep === 2 && (
        <View style={styles.stepBody}>
          <FlatList
            key="step2-grid"
            style={{ flex: 1 }}
            data={members}
            numColumns={3}
            keyExtractor={memberKeyExtractor}
            renderItem={renderSavingsItem}
            extraData={savings}
            windowSize={5}
            maxToRenderPerBatch={12}
            initialNumToRender={12}
            removeClippedSubviews={Platform.OS === 'android'}
            getItemLayout={getGridItemLayout}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.stepListContent}
            columnWrapperStyle={styles.gridColumnWrapper}
            ListHeaderComponent={
              <View>
                <View style={styles.headerRow}>
                  <Text style={styles.stepTitle}>{t('meeting.step_savings')}</Text>
                  <Text style={styles.presentBadge}>
                    {t('meeting.total_saved')}: ₹{totalSavings}
                  </Text>
                </View>
                <View style={styles.voiceRow}>
                  {VoiceButton}
                  <Text style={styles.voiceHint}>{t('meeting.voice_hint_savings')}</Text>
                </View>
                <Text style={styles.savingsHint}>{t('meeting.custom_saving_hint')}</Text>
              </View>
            }
          />
          <View style={styles.stickyFooter}>
            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleNextStep(1)}>
                <ArrowLeft size={18} color="#165A3E" />
                <Text style={styles.secondaryBtnText}>{t('common.back')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => handleNextStep(3)}>
                <Text style={styles.primaryBtnText}>{t('meeting.next_repayments')}</Text>
                <ArrowRight size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* STEP 3: REPAYMENTS */}
      {currentStep === 3 && (
        <View style={styles.stepBody}>
          <FlatList
            key="step3-list"
            style={{ flex: 1 }}
            data={activeLoans}
            keyExtractor={loanKeyExtractor}
            renderItem={renderRepaymentItem}
            extraData={repayments}
            windowSize={5}
            maxToRenderPerBatch={10}
            initialNumToRender={8}
            removeClippedSubviews={Platform.OS === 'android'}
            getItemLayout={getLoanItemLayout}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.stepListContent}
            ListHeaderComponent={
              <View>
                <View style={styles.headerRow}>
                  <Text style={styles.stepTitle}>{t('meeting.step_repayments')}</Text>
                  <Text style={styles.presentBadge}>
                    {t('meeting.total_saved')}: ₹{totalRepayments}
                  </Text>
                </View>
                <View style={styles.voiceRow}>
                  {VoiceButton}
                  <Text style={styles.voiceHint}>{t('meeting.voice_hint_repayments')}</Text>
                </View>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{t('meeting.no_active_loans')}</Text>
              </View>
            }
          />
          <View style={styles.stickyFooter}>
            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleNextStep(2)}>
                <ArrowLeft size={18} color="#165A3E" />
                <Text style={styles.secondaryBtnText}>{t('common.back')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }]} onPress={() => handleNextStep(4)}>
                <Text style={styles.primaryBtnText}>{t('meeting.next_summary')}</Text>
                <ArrowRight size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* STEP 4: SUMMARY & LOCK */}
      {currentStep === 4 && (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.headerRow}>
            <Text style={styles.stepTitle}>{t('meeting.step_summary')}</Text>
          </View>

          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('meeting.total_attendance')}</Text>
              <Text style={styles.summaryValue}>{presentCount} / {members.length}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('meeting.total_saved')}</Text>
              <Text style={styles.summaryValue}>₹{totalSavings}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t('meeting.step_repayments')}</Text>
              <Text style={styles.summaryValue}>₹{totalRepayments}</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryRow}>
              <Text style={styles.summaryGrandLabel}>{t('home.group_balance')}</Text>
              <Text style={styles.summaryGrandValue}>₹{projectedFundBalance.toLocaleString('en-IN')}</Text>
            </View>
          </View>

          {pendingLockConfirmation ? (
            <View style={styles.confirmCard}>
              <Text style={styles.confirmTitle}>{t('meeting.confirm_lock_title')}</Text>
              <Text style={styles.confirmDescription}>{t('meeting.confirm_lock_desc')}</Text>
              <View style={styles.voiceRow}>
                {VoiceButton}
                <Text style={styles.voiceHint}>{t('voice.confirm_mic_hint')}</Text>
              </View>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => setPendingLockConfirmation(false)}
                >
                  <Text style={styles.secondaryBtnText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.lockBtn, { flex: 1 }]}
                  onPress={commitMeeting}
                >
                  <Lock size={18} color="#0F172A" />
                  <Text style={styles.lockBtnText}>{t('common.confirm')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.lockBtn} onPress={handleLockMeeting}>
              <Lock size={20} color="#0F172A" />
              <Text style={styles.lockBtnText}>{t('meeting.end_and_lock')}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      <Modal
        visible={showReceiptPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowReceiptPicker(false)}
      >
        <View style={styles.receiptBackdrop}>
          <View style={styles.receiptSheet}>
            <View style={styles.headerRow}>
              <Text style={styles.stepTitle}>
                {t('receipt.qr_passbook_title', { defaultValue: 'Offline QR Passbook & Receipt' })}
              </Text>
              <TouchableOpacity onPress={() => setShowReceiptPicker(false)} hitSlop={8}>
                <X size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {receiptPickerMembers.map((m) => (
                <TouchableOpacity
                  key={`rec-${m.id}`}
                  style={styles.loanCard}
                  onPress={() => {
                    setShowReceiptPicker(false);
                    setSelectedQrReceipt({
                      groupName,
                      memberName: m.name,
                      role: m.role,
                      type: 'meeting_receipt',
                      amount: m.receiptAmount,
                      totalSavings: m.totalSavings,
                      loanBalance: m.loanBalance,
                      date: new Date().toISOString().slice(0, 10),
                      ckycVerified: Boolean(m.ckycVerified)
                    });
                  }}
                >
                  <View>
                    <Text style={styles.loanBorrower}>{m.name}</Text>
                    <Text style={styles.presentBadge}>
                      {t('home.total_savings')}: ₹{m.totalSavings.toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.summaryValue}>+₹{m.receiptAmount}</Text>
                    <QrCode size={18} color={colors.primary} />
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <QrReceiptModal
        visible={Boolean(selectedQrReceipt)}
        onClose={() => setSelectedQrReceipt(null)}
        receiptData={selectedQrReceipt}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  receiptBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end'
  },
  receiptSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%'
  },
  stepBarContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
    backgroundColor: '#F8F9FA',
    zIndex: 10
  },
  content: { padding: 16, paddingBottom: 100 },
  stepBody: { flex: 1 },
  stepListContent: { padding: 16, paddingBottom: 20 },
  stickyFooter: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0'
  },
  stepBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 4,
    gap: 4
  },
  stepItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepItemActive: { backgroundColor: colors.primary },
  stepText: { fontSize: 10, fontWeight: '800', color: '#64748B' },
  stepTextActive: { color: '#FFFFFF' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4
  },
  stepTitle: { fontSize: 15, fontWeight: '900', color: '#0F172A', flex: 1 },
  listTitle: { fontSize: 15, fontWeight: '800', color: '#1E293B', marginBottom: 8, marginTop: 4 },
  presentBadge: { fontSize: 12, fontWeight: '800', color: colors.primary },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 4
  },
  voiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySurface,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  voiceBtnActive: { backgroundColor: colors.primary },
  voiceBtnText: { fontSize: 11, fontWeight: '800', color: colors.primary },
  voiceHint: { flex: 1, fontSize: 10, color: '#64748B', fontWeight: '600' },
  savingsHint: { fontSize: 10, color: '#94A3B8', fontWeight: '600', marginBottom: 10, paddingHorizontal: 4 },
  gridColumnWrapper: { gap: 8, justifyContent: 'flex-start' },
  memberCard: {
    width: '31.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 8,
    alignItems: 'center',
    marginBottom: 8,
    borderWidth: 1.5
  },
  presentCard: { borderColor: '#A7F3D0' },
  absentCard: { borderColor: '#FECACA' },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  memberName: { fontSize: 11, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  statusText: { fontSize: 9, fontWeight: '800', marginTop: 2 },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 4
  },
  rupeeSign: { fontSize: 11, fontWeight: '800', color: '#64748B' },
  amountInput: {
    flex: 1,
    paddingVertical: 2,
    paddingHorizontal: 2,
    fontSize: 12,
    fontWeight: '900',
    color: '#0F172A',
    textAlign: 'center'
  },
  loanCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: '#E2E8F0'
  },
  loanBorrower: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  loanDetails: { fontSize: 10, color: '#64748B', fontWeight: '600', marginTop: 2 },
  emiBtn: {
    backgroundColor: colors.primarySurface,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexShrink: 0,
    maxWidth: '48%',
    alignItems: 'center'
  },
  emiBtnText: { fontSize: 11, fontWeight: '800', color: colors.primary },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    padding: 30,
    borderRadius: 24,
    alignItems: 'center'
  },
  emptyText: { fontSize: 12, color: '#94A3B8', fontWeight: '600', textAlign: 'center' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderWidth: 1.5,
    borderColor: '#A7F3D0'
  },
  secondaryBtnText: { color: '#165A3E', fontSize: 14, fontWeight: '900' },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0'
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8
  },
  summaryLabel: { fontSize: 12, color: '#64748B', fontWeight: '700' },
  summaryValue: { fontSize: 14, color: '#0F172A', fontWeight: '900' },
  summaryDivider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 6 },
  summaryGrandLabel: { fontSize: 13, color: '#0F172A', fontWeight: '900' },
  summaryGrandValue: { fontSize: 18, color: '#165A3E', fontWeight: '900' },
  confirmCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#FBBF24',
    padding: 16
  },
  confirmTitle: { fontSize: 15, fontWeight: '900', color: '#0F172A' },
  confirmDescription: { fontSize: 12, color: '#475569', marginTop: 4, marginBottom: 12 },
  lockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FBBF24',
    borderRadius: 18,
    paddingVertical: 16
  },
  lockBtnText: { fontSize: 15, fontWeight: '900', color: '#0F172A' }
});
