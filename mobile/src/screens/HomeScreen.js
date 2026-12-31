import React, { useState, useCallback, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { speakHindi } from '../services/permissions';
import {
  Calendar,
  PiggyBank,
  HandCoins,
  FileText,
  Volume2,
  ArrowUpRight,
  UserCheck,
  UserPlus,
  X,
  QrCode
} from 'lucide-react-native';
import { getGroupSummary, addMember, getDatabase, subscribeLocalDbMutations } from '../services/db';
import { calculatePanchasutraCompliance } from '../services/panchasutra';
import {
  setMemberAccessPin,
  subscribeMobileSyncChanges,
  syncMobileWithCloud
} from '../services/sync';
import { getMemberAccessContext } from '../services/memberIdentity';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';
import PanchasutraCard from '../components/PanchasutraCard';
import QrReceiptModal from '../components/QrReceiptModal';

const GROUP_ID = 1;

export default function HomeScreen({ navigation }) {
  const { t, i18n } = useTranslation();
  const [balance, setBalance] = useState({ fund: 0, savings: 0, loans: 0, members: 0 });
  const [panchasutraData, setPanchasutraData] = useState(null);
  const [groupName, setGroupName] = useState('सखीनिधि SHG');
  const [qrReceipt, setQrReceipt] = useState(null);
  const [access, setAccess] = useState({ isMember: false, isPresident: false, selfMember: null });
  const [refreshing, setRefreshing] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [savingMember, setSavingMember] = useState(false);
  const [memberForm, setMemberForm] = useState({
    memberId: null,
    name: '',
    phone: '',
    village: '',
    address: '',
    memberPin: ''
  });

  const loadData = useCallback(async () => {
    try {
      const context = await getMemberAccessContext(GROUP_ID);
      setAccess(context);
      const db = await getDatabase();
      const groupRows = await db.getAllAsync('SELECT name FROM groups WHERE id = ? LIMIT 1;', [GROUP_ID]);
      setGroupName(groupRows[0]?.name || 'सखीनिधि SHG');

      if (context.isMember) {
        // Normal members only see their own money figures, never group totals.
        if (!context.selfMember) {
          setBalance({ fund: 0, savings: 0, loans: 0, members: 0 });
          setPanchasutraData(null);
          return;
        }
        const memberId = context.selfMember.id;
        const savingRows = await db.getAllAsync(
          'SELECT amount, reversed FROM savings WHERE member_id = ?;',
          [memberId]
        );
        const loanRows = await db.getAllAsync(
          'SELECT principal, status FROM loans WHERE member_id = ? AND status != ?;',
          [memberId, 'cancelled']
        );
        const repaidRows = await db.getAllAsync(
          'SELECT r.principal_paid, r.reversed FROM repayments r JOIN loans l ON l.id = r.loan_id WHERE l.member_id = ?;',
          [memberId]
        );
        const meetingRows = await db.getAllAsync(
          'SELECT id, status FROM meetings WHERE group_id = ?;',
          [GROUP_ID]
        );
        const attendanceRows = await db.getAllAsync(
          'SELECT status FROM attendance WHERE member_id = ?;',
          [memberId]
        );
        const savings = savingRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
        const disbursed = loanRows.reduce((sum, row) => sum + (Number(row.principal) || 0), 0);
        const repaid = repaidRows.reduce((sum, row) => sum + (Number(row.principal_paid) || 0), 0);
        const memberRows = await db.getAllAsync(
          'SELECT COUNT(*) AS count FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1;',
          [GROUP_ID]
        );
        setBalance({
          fund: savings,
          savings,
          loans: Math.max(0, disbursed - repaid),
          members: Number(memberRows[0]?.count) || 0
        });
        setPanchasutraData(calculatePanchasutraCompliance({
          members: [context.selfMember],
          meetings: meetingRows.map((m) => ({ ...m, locked: m.status === 'locked' })),
          attendance: attendanceRows,
          savings: savingRows,
          loans: loanRows,
          repayments: repaidRows,
          isMember: true
        }));
        return;
      }

      const summary = await getGroupSummary(GROUP_ID);
      const [mRows, meetRows, attRows, savRows, lRows, repRows] = await Promise.all([
        db.getAllAsync('SELECT id FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1;', [GROUP_ID]),
        db.getAllAsync('SELECT id, status FROM meetings WHERE group_id = ?;', [GROUP_ID]),
        db.getAllAsync('SELECT status FROM attendance;', []),
        db.getAllAsync('SELECT amount, reversed FROM savings;', []),
        db.getAllAsync('SELECT principal, status FROM loans WHERE group_id = ?;', [GROUP_ID]),
        db.getAllAsync('SELECT principal_paid, reversed FROM repayments;', [])
      ]);
      setBalance({
        fund: Number(summary.fundBalance) || 0,
        savings: Number(summary.savingsTotal) || 0,
        loans: Number(summary.loansOutstanding) || 0,
        members: Number(summary.memberCount) || 0
      });
      setPanchasutraData(calculatePanchasutraCompliance({
        members: mRows,
        meetings: meetRows.map((m) => ({ ...m, locked: m.status === 'locked' })),
        attendance: attRows,
        savings: savRows,
        loans: lRows,
        repayments: repRows,
        isMember: false
      }));
    } catch (e) {
      console.warn('Load data err:', e);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    loadData();
  }, [loadData]));
  useEffect(() => {
    const unsubSync = subscribeMobileSyncChanges(loadData);
    const unsubLocal = subscribeLocalDbMutations(loadData);
    return () => {
      unsubSync();
      unsubLocal();
    };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await syncMobileWithCloud();
    await loadData();
    setRefreshing(false);
  };

  const speakBalance = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    speakHindi(
      t('home.balance_speech', {
        fundBalance: balance.fund,
        totalSavings: balance.savings,
        loansOutstanding: balance.loans
      }),
      { lang: i18n.language }
    );
  };

  const handlePressTile = (screenName, params = {}) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate(screenName, params);
  };

  const resetMemberForm = () => {
    setMemberForm({ memberId: null, name: '', phone: '', village: '', address: '', memberPin: '' });
  };

  const handleSaveMember = async () => {
    if (!access.canAddMember) {
      Alert.alert(t('members.privileged_only', {
        defaultValue: 'Only President, Treasurer, or Sachiv can add members.'
      }));
      return;
    }
    const name = memberForm.name.trim();
    if (!name) {
      Alert.alert(t('members.name_required'));
      return;
    }
    if (!/^\d{6,12}$/.test(memberForm.memberPin)) {
      Alert.alert(t('members.member_pin_required', {
        defaultValue: 'Set a personal PIN with 6–12 digits for this member.'
      }));
      return;
    }
    setSavingMember(true);
    try {
      let memberId = memberForm.memberId;
      if (!memberId) {
        const member = await addMember({
          group_id: GROUP_ID,
          name,
          phone: memberForm.phone.trim() || null,
          village: memberForm.village.trim() || null,
          address: memberForm.address.trim() || null
        });
        memberId = member.id;
        setMemberForm((previous) => ({ ...previous, memberId }));
      }
      await setMemberAccessPin(memberId, memberForm.memberPin);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowAddMember(false);
      resetMemberForm();
      await loadData();
      Alert.alert(t('members.added_success', { name }));
    } catch (e) {
      Alert.alert(t('common.save_error'), e.message);
    } finally {
      setSavingMember(false);
    }
  };

  const fundLabel = access.isMember
    ? t('home.my_savings', { defaultValue: 'My savings' })
    : t('home.group_balance');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#165A3E']} />}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
      renderToHardwareTextureAndroid={true}
    >
      {/* 1. Fund Balance Card */}
      <View>
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={speakBalance}
          style={styles.balanceCard}
        >
          <View style={styles.cardHeader}>
            <View style={styles.badgeRow}>
              <View style={styles.pulseDot} />
              <Text style={styles.cardHeaderTitle} numberOfLines={1} ellipsizeMode="tail">
                {fundLabel.toUpperCase()}
              </Text>
            </View>
            <View style={styles.listenPill}>
              <Volume2 size={14} color="#FBBF24" />
              <Text style={styles.listenText}>{t('home.listen')}</Text>
            </View>
          </View>

          <Text style={styles.fundAmount} numberOfLines={1} adjustsFontSizeToFit>
            ₹{balance.fund.toLocaleString('en-IN')}
          </Text>

          <View style={styles.cardDivider} />

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <View style={[styles.statDot, { backgroundColor: '#34D399' }]} />
              <Text style={styles.statLabel}>
                {access.isMember
                  ? `${t('home.my_loan_outstanding', { defaultValue: 'My loan' })}: `
                  : `${t('home.total_savings')}: `}
              </Text>
              <Text style={styles.statValue}>
                ₹{(access.isMember ? balance.loans : balance.savings).toLocaleString('en-IN')}
              </Text>
            </View>

            {access.isMember ? (
              <View style={styles.statItem}>
                <View style={[styles.statDot, { backgroundColor: '#FBBF24' }]} />
                <Text style={styles.statLabel}>{t('home.active_members')}: </Text>
                <Text style={[styles.statValue, { color: '#FCD34D' }]}>{balance.members}</Text>
              </View>
            ) : (
              <View style={styles.statItem}>
                <View style={[styles.statDot, { backgroundColor: '#FBBF24' }]} />
                <Text style={styles.statLabel}>{t('home.loans_outstanding')}: </Text>
                <Text style={[styles.statValue, { color: '#FCD34D' }]}>₹{balance.loans.toLocaleString('en-IN')}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {/* 2. Quick Actions Section Header */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('home.quick_actions')}</Text>
        <Text style={styles.sectionSub}>{t('home.one_tap_shortcut')}</Text>
      </View>

      {/* 3. Action Tiles */}
      <View style={styles.tilesGrid}>
        {/* Weekly Meeting Tile */}
        <View style={styles.tileWrapper}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handlePressTile('MeetingTab')}
            style={[styles.tileCard, { borderColor: 'rgba(22,90,62,0.18)' }]}
          >
            <View style={[styles.tileIconCircle, { backgroundColor: '#ECFDF5' }]}>
              <Calendar size={24} color="#165A3E" strokeWidth={2.5} />
            </View>
            <Text style={styles.tileTitle}>{t('home.weekly_meeting')}</Text>
            <Text style={styles.tileSubtitle}>{t('home.meeting_tile')}</Text>
            <View style={styles.tileFooter}>
              <Text style={[styles.tileActionText, { color: '#165A3E' }]}>{t('home.start_action')}</Text>
              <ArrowUpRight size={14} color="#165A3E" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Record Savings Tile */}
        <View style={styles.tileWrapper}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handlePressTile('MeetingTab', { resetStep: Date.now() })}
            style={[styles.tileCard, { borderColor: 'rgba(232,137,43,0.2)' }]}
          >
            <View style={[styles.tileIconCircle, { backgroundColor: '#FFFBEB' }]}>
              <PiggyBank size={24} color="#E8892B" strokeWidth={2.5} />
            </View>
            <Text style={styles.tileTitle}>{t('home.record_savings')}</Text>
            <Text style={styles.tileSubtitle}>{t('home.savings_tile')}</Text>
            <View style={styles.tileFooter}>
              <Text style={[styles.tileActionText, { color: '#E8892B' }]}>{t('home.view_deposits')}</Text>
              <ArrowUpRight size={14} color="#E8892B" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Loans Management Tile */}
        <View style={styles.tileWrapper}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handlePressTile('LoansTab')}
            style={[styles.tileCard, { borderColor: 'rgba(225,29,72,0.18)' }]}
          >
            <View style={[styles.tileIconCircle, { backgroundColor: '#FFF1F2' }]}>
              <HandCoins size={24} color="#E11D48" strokeWidth={2.5} />
            </View>
            <Text style={styles.tileTitle}>{t('home.new_loan_emi')}</Text>
            <Text style={styles.tileSubtitle}>{t('home.loans_tile')}</Text>
            <View style={styles.tileFooter}>
              <Text style={[styles.tileActionText, { color: '#E11D48' }]}>{t('home.emi_account')}</Text>
              <ArrowUpRight size={14} color="#E11D48" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Passbook & Score Reports Tile */}
        <View style={styles.tileWrapper}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => handlePressTile('ReportsTab')}
            style={[styles.tileCard, { borderColor: 'rgba(37,99,235,0.18)' }]}
          >
            <View style={[styles.tileIconCircle, { backgroundColor: '#EFF6FF' }]}>
              <FileText size={24} color="#2563EB" strokeWidth={2.5} />
            </View>
            <Text style={styles.tileTitle}>{t('home.passbook_score')}</Text>
            <Text style={styles.tileSubtitle}>{t('home.reports_tile')}</Text>
            <View style={styles.tileFooter}>
              <Text style={[styles.tileActionText, { color: '#2563EB' }]}>{t('reports.download')}</Text>
              <ArrowUpRight size={14} color="#2563EB" />
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {/* 4. Add Member CTA — President, Treasurer & Sachiv */}
      {access.canAddMember ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setShowAddMember(true);
          }}
          style={styles.addMemberBanner}
        >
          <View style={styles.addMemberIconCircle}>
            <UserPlus size={20} color="#165A3E" strokeWidth={2.5} />
          </View>
          <View style={styles.ckycTextCol}>
            <Text style={styles.ckycTitle}>{t('members.add_member_btn')}</Text>
            <Text style={styles.ckycSub}>
              {t('home.active_members')}: {balance.members}
            </Text>
          </View>
          <ArrowUpRight size={18} color="#165A3E" />
        </TouchableOpacity>
      ) : null}

      {/* 5. CKYC Verification Banner */}
      <View>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => handlePressTile('CkycTab')}
          style={styles.ckycBanner}
        >
          <View style={styles.ckycIconCircle}>
            <UserCheck size={22} color="#165A3E" strokeWidth={2.5} />
          </View>
          <View style={styles.ckycTextCol}>
            <Text style={styles.ckycTitle}>{t('ckyc.title')}</Text>
            <Text style={styles.ckycSub}>{t('ckyc.subtitle')}</Text>
          </View>
          <ArrowUpRight size={18} color="#165A3E" />
        </TouchableOpacity>
      </View>

      {/* 6. Offline QR Digital Passbook Quick Button (Member) */}
      {access.isMember && access.selfMember ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setQrReceipt({
            groupName,
            memberName: access.selfMember.name,
            role: access.selfMember.role,
            type: 'passbook',
            amount: 0,
            totalSavings: balance.savings,
            loanBalance: balance.loans,
            date: new Date().toISOString().slice(0, 10),
            ckycVerified: access.selfMember.ckyc_status === 'verified'
          })}
          style={styles.addMemberBanner}
        >
          <View style={styles.addMemberIconCircle}>
            <QrCode size={20} color="#165A3E" strokeWidth={2.5} />
          </View>
          <View style={styles.ckycTextCol}>
            <Text style={styles.ckycTitle}>
              {t('receipt.qr_passbook_title', { defaultValue: 'Offline QR Passbook & Receipt' })}
            </Text>
            <Text style={styles.ckycSub}>
              {t('receipt.share_whatsapp_pdf', { defaultValue: 'Share PDF Receipt (WhatsApp)' })}
            </Text>
          </View>
          <ArrowUpRight size={18} color="#165A3E" />
        </TouchableOpacity>
      ) : null}

      {/* 7. Panchasutra Compliance Dashboard */}
      {panchasutraData ? (
        <PanchasutraCard compliance={panchasutraData} isMember={access.isMember} />
      ) : null}

      <QrReceiptModal
        visible={Boolean(qrReceipt)}
        onClose={() => setQrReceipt(null)}
        receiptData={qrReceipt}
      />

      {/* Add Member Modal */}
      <Modal
        visible={showAddMember}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddMember(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('members.add_title')}</Text>
              <TouchableOpacity onPress={() => setShowAddMember(false)} hitSlop={8}>
                <X size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>{t('members.name_label')}</Text>
            <TextInput
              style={styles.input}
              value={memberForm.name}
              onChangeText={(v) => setMemberForm((p) => ({ ...p, name: v }))}
              placeholder={t('members.name_placeholder')}
              placeholderTextColor="#94A3B8"
              autoFocus
            />

            <Text style={styles.inputLabel}>
              {t('members.member_pin', { defaultValue: 'Personal member PIN (6–12 digits)' })}
            </Text>
            <TextInput
              style={styles.input}
              value={memberForm.memberPin}
              onChangeText={(value) => setMemberForm((p) => ({
                ...p,
                memberPin: value.replace(/\D/g, '').slice(0, 12)
              }))}
              placeholder={t('members.member_pin_hint', { defaultValue: 'Give this PIN privately to the member' })}
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={12}
            />

            <Text style={styles.inputLabel}>{t('members.phone_label')}</Text>
            <TextInput
              style={styles.input}
              value={memberForm.phone}
              onChangeText={(v) => setMemberForm((p) => ({ ...p, phone: v }))}
              placeholder="98765 43210"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />

            <Text style={styles.inputLabel}>{t('members.village_label')}</Text>
            <TextInput
              style={styles.input}
              value={memberForm.village}
              onChangeText={(v) => setMemberForm((p) => ({ ...p, village: v }))}
              placeholder={t('members.village_label')}
              placeholderTextColor="#94A3B8"
            />

            <Text style={styles.inputLabel}>{t('members.address_label')}</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={memberForm.address}
              onChangeText={(v) => setMemberForm((p) => ({ ...p, address: v }))}
              placeholder={t('ckyc.address_placeholder')}
              placeholderTextColor="#94A3B8"
              multiline
            />

            <TouchableOpacity
              style={[styles.saveMemberBtn, savingMember && { opacity: 0.7 }]}
              onPress={handleSaveMember}
              disabled={savingMember}
            >
              {savingMember ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveMemberBtnText}>{t('members.save_member')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: 16,
    paddingBottom: 100
  },
  balanceCard: {
    backgroundColor: colors.primary,
    borderRadius: 28,
    padding: 22,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 8,
    marginBottom: 20
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#34D399',
    marginRight: 6
  },
  cardHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#A7F3D0',
    letterSpacing: 0.5,
    flexShrink: 1
  },
  listenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    gap: 4
  },
  listenText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700'
  },
  fundAmount: {
    fontSize: 38,
    fontWeight: '900',
    color: '#FFFFFF',
    marginVertical: 4
  },
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginVertical: 14
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10
  },
  statItem: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    flex: 1,
    minWidth: '45%'
  },
  statDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6
  },
  statLabel: {
    fontSize: 12,
    color: '#D1FAE5',
    fontWeight: '600',
    flexShrink: 1
  },
  statValue: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '800'
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B'
  },
  sectionSub: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '700'
  },
  tilesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20
  },
  tileWrapper: {
    width: '48%'
  },
  tileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1.5,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
    minHeight: 140,
    justifyContent: 'space-between'
  },
  tileIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  tileTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    marginBottom: 2
  },
  tileSubtitle: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600'
  },
  tileFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8
  },
  tileActionText: {
    fontSize: 11,
    fontWeight: '800'
  },
  addMemberBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 24,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
    gap: 12,
    marginBottom: 12
  },
  addMemberIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0'
  },
  ckycBanner: {
    backgroundColor: colors.primarySurface,
    borderRadius: 24,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    gap: 12
  },
  ckycIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  ckycTextCol: {
    flex: 1
  },
  ckycTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.primary
  },
  ckycSub: {
    fontSize: 11,
    color: '#065F46',
    fontWeight: '500',
    marginTop: 2
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end'
  },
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
    marginBottom: 14
  },
  modalTitle: { fontSize: 17, fontWeight: '900', color: '#0F172A', flex: 1 },
  inputLabel: { fontSize: 12, fontWeight: '800', color: '#475569', marginBottom: 4, marginTop: 10 },
  input: {
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC'
  },
  multilineInput: { minHeight: 64, textAlignVertical: 'top' },
  saveMemberBtn: {
    marginTop: 18,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center'
  },
  saveMemberBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' }
});
