import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react-native';
import { colors } from '../theme/colors';
import Text from './LocalizedText';

const DEFAULT_LABELS = {
  regular_meetings: 'Regular Meetings',
  regular_savings: 'Regular Savings',
  internal_lending: 'Internal Lending',
  regular_repayments: 'Regular Repayments',
  up_to_date_books: 'Up-to-date Books'
};

export default function PanchasutraCard({ compliance, isMember = false }) {
  const { t } = useTranslation();
  if (!compliance) return null;

  const { passedCount, totalPillars, isReady, pillars = [] } = compliance;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={[styles.iconBox, { backgroundColor: isReady ? '#ECFDF5' : '#FEF3C7' }]}>
            <ShieldCheck size={18} color={isReady ? '#065F46' : '#92400E'} strokeWidth={2.5} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {t('panchasutra.title', { defaultValue: 'Panchasutra Compliance' })}
            </Text>
            <Text style={styles.subtitle}>
              {isMember
                ? t('panchasutra.member_subtitle', { defaultValue: 'My 5-pillar SHG readiness' })
                : t('panchasutra.group_subtitle', { defaultValue: '5 NRLM/NABARD bank-linkage pillars' })}
            </Text>
          </View>
        </View>

        <View style={[styles.badge, isReady ? styles.badgeReady : styles.badgeAttention]}>
          <Text style={[styles.badgeText, { color: isReady ? '#065F46' : '#92400E' }]}>
            {isReady
              ? t('panchasutra.bank_ready', { defaultValue: 'Bank Loan Ready' })
              : t('panchasutra.needs_attention', { defaultValue: 'Needs Attention' })}
            {` · ${passedCount}/${totalPillars}`}
          </Text>
        </View>
      </View>

      <View style={styles.list}>
        {pillars.map((pillar) => (
          <View key={pillar.id} style={styles.row}>
            <View style={styles.rowLeft}>
              {pillar.passed ? (
                <CheckCircle2 size={16} color="#16A34A" strokeWidth={2.5} />
              ) : (
                <AlertCircle size={16} color="#D97706" strokeWidth={2.5} />
              )}
              <Text style={styles.pillarName}>
                {t(`panchasutra.pillar_${pillar.id}`, {
                  defaultValue: DEFAULT_LABELS[pillar.id] || pillar.id
                })}
              </Text>
            </View>
            <Text style={[styles.metric, { color: pillar.passed ? '#065F46' : '#92400E' }]}>
              {pillar.metric}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border
  },
  header: {
    marginBottom: 12
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.text
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 1
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999
  },
  badgeReady: {
    backgroundColor: '#ECFDF5'
  },
  badgeAttention: {
    backgroundColor: '#FEF3C7'
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900'
  },
  list: {
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1
  },
  pillarName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
    flex: 1
  },
  metric: {
    fontSize: 12,
    fontWeight: '800'
  }
});
