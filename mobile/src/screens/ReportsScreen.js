import React, { useCallback, useState, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useTranslation } from 'react-i18next';
import { FileText, Download, QrCode } from 'lucide-react-native';
import { getDatabase, getGroupSummary, getLoansWithRemaining, isMemberStrictlyVerified, subscribeLocalDbMutations } from '../services/db';
import { calculateGroupCreditScore, calculateMemberCreditScore } from '../services/score';
import { calculatePanchasutraCompliance } from '../services/panchasutra';
import { getMemberAccessContext } from '../services/memberIdentity';
import { subscribeMobileSyncChanges } from '../services/sync';
import { colors } from '../theme/colors';
import Text from '../components/LocalizedText';
import CreditScoreCard from '../components/CreditScoreCard';
import PanchasutraCard from '../components/PanchasutraCard';
import QrReceiptModal from '../components/QrReceiptModal';

const GROUP_ID = 1;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function table(title, headers, rows) {
  return `
    <div class="header">
      <h1>सखीनिधि (SakhiNidhi)</h1>
      <p><strong>${escapeHtml(title)}</strong></p>
    </div>
    <table>
      <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.length
          ? rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${headers.length}">—</td></tr>`}
      </tbody>
    </table>
    <div class="footer">
      <p>SakhiNidhi SHG Microfinance • ${escapeHtml(new Date().toLocaleDateString('hi-IN'))}</p>
    </div>
  `;
}

function buildReportHtml({ html }) {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 24px; color: #1E293B; }
          .header { text-align: center; border-bottom: 3px solid #165A3E; padding-bottom: 12px; margin-bottom: 20px; }
          h1 { color: #165A3E; margin: 0; font-size: 24px; }
          p { margin: 4px 0; font-size: 13px; color: #64748B; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
          th { background: #165A3E; color: #FFF; padding: 10px; text-align: left; }
          td { padding: 8px 10px; border-bottom: 1px solid #E2E8F0; }
          .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #94A3B8; }
        </style>
      </head>
      <body>${html}</body>
    </html>
  `;
}

export default function ReportsScreen() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [data, setData] = useState({ members: [], loans: [], meetings: [], groupName: 'सखीनिधि SHG' });
  const [scoreData, setScoreData] = useState(null);
  const [panchasutraData, setPanchasutraData] = useState(null);
  const [qrReceipt, setQrReceipt] = useState(null);
  const [access, setAccess] = useState({ isMember: false, selfMember: null });

  const loadData = useCallback(async () => {
    try {
      const db = await getDatabase();
      const context = await getMemberAccessContext(GROUP_ID);
      setAccess(context);
      const allMembers = await db.getAllAsync(
        'SELECT * FROM members WHERE group_id = ? AND COALESCE(active, 1) = 1 ORDER BY id ASC;',
        [GROUP_ID]
      );
      // Normal members never receive other people's rows. Their score uses
      // only their own savings, attendance, and loans.
      const members = context.isMember
        ? allMembers.filter((member) => Number(member.id) === Number(context.selfMemberId))
        : allMembers;
      const allSavings = await db.getAllAsync('SELECT * FROM savings;');
      const allAttendance = await db.getAllAsync('SELECT * FROM attendance;');
      const ownMemberId = Number(context.selfMemberId);
      const savings = context.isMember
        ? allSavings.filter((entry) => Number(entry.member_id) === ownMemberId)
        : allSavings;
      const attendance = context.isMember
        ? allAttendance.filter((entry) => Number(entry.member_id) === ownMemberId)
        : allAttendance;
      const allLoans = await getLoansWithRemaining(GROUP_ID);
      const loans = context.isMember
        ? allLoans.filter((loan) => Number(loan.member_id) === ownMemberId)
        : allLoans;
      const allRepayments = await db.getAllAsync('SELECT * FROM repayments;');
      const repayments = context.isMember
        ? allRepayments.filter((entry) => Number(entry.member_id) === ownMemberId)
        : allRepayments;
      const groupRows = await db.getAllAsync('SELECT name FROM groups WHERE id = ? LIMIT 1;', [GROUP_ID]);
      const groupName = groupRows[0]?.name || 'सखीनिधि SHG';
      const meetings = await db.getAllAsync(
        'SELECT * FROM meetings WHERE group_id = ? ORDER BY meeting_number DESC;',
        [GROUP_ID]
      );
      const memberIds = new Set(members.map((m) => Number(m.id)));
      const meetingIds = new Set(meetings.map((m) => Number(m.id)));
      const groupAttendance = context.isMember
        ? attendance.filter((entry) => Number(entry.member_id) === ownMemberId)
        : attendance.filter(
            (entry) => memberIds.has(Number(entry.member_id)) || meetingIds.has(Number(entry.meeting_id))
          );
      const groupSavings = savings.filter((entry) => memberIds.has(Number(entry.member_id)));
      const savingsByMember = {};
      groupSavings
        .forEach((s) => {
          savingsByMember[s.member_id] = (savingsByMember[s.member_id] || 0) + (Number(s.amount) || 0);
        });
      const activeLoansByMember = {};
      loans
        .filter((l) => l.status === 'active' || l.status === 'overdue')
        .forEach((l) => {
          activeLoansByMember[l.member_id] = (activeLoansByMember[l.member_id] || 0) + (Number(l.remaining_principal ?? l.principal) || 0);
        });

      setData({
        members: members.map((m) => ({
          ...m,
          total_savings: savingsByMember[m.id] || 0,
          active_loan: activeLoansByMember[m.id] || 0,
          verified: isMemberStrictlyVerified(m)
        })),
        loans,
        meetings,
        groupName
      });
      const scoreMeetings = meetings.map((meeting) => ({
          ...meeting,
          locked: meeting.status === 'locked'
        }));
      const scoreAttendance = groupAttendance.map((entry) => ({
          ...entry,
          status: entry.status || 'present'
        }));
      const scoreSavings = groupSavings.map((entry) => ({
          ...entry,
          reversed: Boolean(entry.reversed)
        }));
      const scoreLoans = loans.filter(
        (loan) => memberIds.has(Number(loan.member_id))
      );
      setScoreData(context.isMember
        ? calculateMemberCreditScore({
            member: context.selfMember,
            meetings: scoreMeetings,
            attendance: scoreAttendance,
            savings: scoreSavings,
            loans: scoreLoans
          })
        : calculateGroupCreditScore({
            members,
            meetings: scoreMeetings,
            attendance: scoreAttendance,
            savings: scoreSavings,
            loans: scoreLoans
          }));
      setPanchasutraData(calculatePanchasutraCompliance({
        members,
        meetings: scoreMeetings,
        attendance: scoreAttendance,
        savings: scoreSavings,
        loans: scoreLoans,
        repayments: repayments.filter((r) => !r.reversed),
        isMember: context.isMember
      }));
    } catch (e) {
      console.warn('Reports load error:', e);
    } finally {
      setLoading(false);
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

  // Normal members can only download their own statement; group-wide registers
  // stay with the President, Treasurer, and Sachiv.
  const reportDefinitions = access.isMember
    ? [
        {
          id: 'passbook',
          title: t('reports.my_passbook', { defaultValue: 'My passbook' }),
          desc: t('reports.my_passbook_desc', {
            defaultValue: 'Your own savings, loan balance, and CKYC status only.'
          }),
          badge: t('reports.offline_db_badge')
        },
        {
          id: 'loans',
          title: t('reports.my_loans', { defaultValue: 'My loans' }),
          desc: t('reports.my_loans_desc', { defaultValue: 'Your own loan register only.' }),
          badge: t('reports.loan_register')
        }
      ]
    : [
        {
          id: 'passbook',
          title: t('reports.passbook'),
          desc: t('reports.cash_book_desc'),
          badge: t('reports.offline_db_badge')
        },
        {
          id: 'ledger',
          title: t('reports.cash_book'),
          desc: t('reports.cash_book_desc'),
          badge: t('reports.bank_scan_badge')
        },
        {
          id: 'loans',
          title: t('reports.loan_register'),
          desc: t('reports.loan_reg_desc'),
          badge: t('reports.loan_register')
        },
        {
          id: 'attendance',
          title: t('reports.attendance_register'),
          desc: t('reports.att_reg_desc'),
          badge: t('reports.attendance_register')
        }
      ];

  const generatePdf = async (definition) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setGenerating(true);
    try {
      const summary = await getGroupSummary(GROUP_ID);
      const groupName = summary.group?.name || t('app_name');
      let html = '';

      if (definition.id === 'passbook') {
        html = table(
          `${groupName} — ${definition.title}`,
          [t('ckyc.full_name'), t('home.total_savings'), t('home.loans_outstanding'), t('ckyc.title')],
          data.members.map((m) => [
            m.name,
            `₹${Number(m.total_savings).toLocaleString('en-IN')}`,
            `₹${Number(m.active_loan).toLocaleString('en-IN')}`,
            m.verified ? t('ckyc.verified') : t('ckyc.pending')
          ])
        );
      } else if (definition.id === 'ledger') {
        html = table(
          `${groupName} — ${definition.title}`,
          [t('meeting.step_attendance'), t('meeting.total_saved'), t('meeting.step_repayments'), t('home.total_savings')],
          data.meetings.map((m) => [
            `#${m.meeting_number}`,
            `₹${Number(m.total_savings || 0).toLocaleString('en-IN')}`,
            `₹${Number(m.total_repayments || 0).toLocaleString('en-IN')}`,
            m.date || '—'
          ])
        );
      } else if (definition.id === 'loans') {
        html = table(
          `${groupName} — ${definition.title}`,
          [t('ckyc.full_name'), t('loans.loan_amount'), t('loans.balance_principal'), t('loans.due_date')],
          data.loans.map((l) => [
            l.borrower_name,
            `₹${Number(l.principal || 0).toLocaleString('en-IN')}`,
            `₹${Number(l.remaining_principal ?? l.principal).toLocaleString('en-IN')}`,
            l.due_date || '—'
          ])
        );
      } else {
        html = table(
          `${groupName} — ${definition.title}`,
          [t('meeting.step_attendance'), t('meeting.members_count')],
          data.meetings.map((m) => [`#${m.meeting_number}`, String(m.total_attendance || 0)])
        );
      }

      const { uri } = await Print.printToFileAsync({ html: buildReportHtml({ html }) });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri);
      } else {
        Alert.alert(t('reports.download'), uri);
      }
    } catch (error) {
      console.warn('PDF error:', error);
      Alert.alert(t('reports.backup_error'));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      overScrollMode="never"
      renderToHardwareTextureAndroid={true}
    >
      <Text style={styles.title}>{t('reports.title')}</Text>
      <Text style={styles.sub}>{t('reports.data_mgmt_desc')}</Text>
      {scoreData ? <CreditScoreCard scoreData={scoreData} /> : null}
      {panchasutraData ? <PanchasutraCard compliance={panchasutraData} isMember={access.isMember} /> : null}

      {data.members.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.iconCircle}>
              <QrCode size={22} color="#165A3E" strokeWidth={2.5} />
            </View>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {t('receipt.offline_badge', { defaultValue: 'Offline QR' })}
              </Text>
            </View>
          </View>
          <Text style={styles.cardTitle}>
            {t('receipt.qr_passbook_title', { defaultValue: 'Offline QR Passbook & Receipt' })}
          </Text>
          <Text style={styles.cardDesc}>
            {t('receipt.qr_passbook_desc', {
              defaultValue: 'Tap a member to view offline verification QR and share a WhatsApp PDF receipt.'
            })}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 4 }}>
            {data.members.map((m) => (
              <TouchableOpacity
                key={`qr-${m.id}`}
                style={styles.qrMemberChip}
                onPress={() => setQrReceipt({
                  groupName: data.groupName,
                  memberName: m.name,
                  role: m.role,
                  type: 'passbook',
                  amount: 0,
                  totalSavings: m.total_savings,
                  loanBalance: m.active_loan,
                  date: new Date().toISOString().slice(0, 10),
                  ckycVerified: Boolean(m.verified)
                })}
              >
                <QrCode size={14} color="#165A3E" />
                <Text style={styles.qrMemberChipText}>{m.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      ) : (
        reportDefinitions.map((r) => (
          <View key={r.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.iconCircle}>
                <FileText size={22} color="#165A3E" strokeWidth={2.5} />
              </View>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{r.badge}</Text>
              </View>
            </View>

            <Text style={styles.cardTitle}>{r.title}</Text>
            <Text style={styles.cardDesc}>{r.desc}</Text>

            <TouchableOpacity
              style={[styles.downloadBtn, generating && { opacity: 0.6 }]}
              onPress={() => generatePdf(r)}
              disabled={generating}
            >
              <Download size={16} color="#FFFFFF" strokeWidth={2.5} />
              <Text style={styles.downloadBtnText}>{t('reports.download_pdf')}</Text>
            </TouchableOpacity>
          </View>
        ))
      )}

      <QrReceiptModal
        visible={Boolean(qrReceipt)}
        onClose={() => setQrReceipt(null)}
        receiptData={qrReceipt}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 100 },
  title: { fontSize: 18, fontWeight: '900', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textMuted, fontWeight: '600', marginTop: 2, marginBottom: 16 },
  loadingCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 30,
    alignItems: 'center',
    gap: 10
  },
  loadingText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badge: {
    backgroundColor: colors.accentSurface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.accentDark },
  cardTitle: { fontSize: 15, fontWeight: '900', color: colors.textPrimary, marginBottom: 4 },
  cardDesc: { fontSize: 12, color: colors.textMuted, marginBottom: 16 },
  downloadBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 16,
    gap: 8
  },
  downloadBtnText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  qrMemberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12
  },
  qrMemberChipText: { fontSize: 12.5, fontWeight: '800', color: '#065F46' }
});
