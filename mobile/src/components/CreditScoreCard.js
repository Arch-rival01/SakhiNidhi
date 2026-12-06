import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Award } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { colors } from '../theme/colors';
import Text from './LocalizedText';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RADIUS = 48;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const BAND_LABELS = {
  Excellent: 'Excellent',
  Good: 'Good',
  Fair: 'Fair',
  Weak: 'Needs improvement',
  'Insufficient data': 'Not enough records'
};

const BAND_TRANSLATION_KEYS = {
  Excellent: 'score.band_excellent',
  Good: 'score.band_good',
  Fair: 'score.band_fair',
  Weak: 'score.band_weak',
  'Insufficient data': 'score.band_insufficient'
};

export default function CreditScoreCard({ scoreData }) {
  const { t } = useTranslation();
  const [progress] = useState(() => new Animated.Value(0));
  const score = Number.isFinite(scoreData?.totalScore) ? scoreData.totalScore : 0;
  const offset = progress.interpolate({
    inputRange: [0, 100],
    outputRange: [CIRCUMFERENCE, 0]
  });

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: score,
      duration: 900,
      useNativeDriver: false
    }).start();
  }, [progress, score]);

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Award size={20} color={colors.accent} />
        <Text style={styles.title}>
          {t('score.title', { defaultValue: 'SHG credit-health estimate' })}
        </Text>
      </View>

      <View style={styles.gauge}>
        <Svg width="132" height="132" viewBox="0 0 120 120">
          <Circle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="10"
          />
          <AnimatedCircle
            cx="60"
            cy="60"
            r={RADIUS}
            fill="none"
            stroke={scoreData?.bandColor || '#64748B'}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            rotation="-90"
            origin="60, 60"
          />
        </Svg>
        <View style={styles.scoreLabel}>
          <Text style={[styles.score, { color: scoreData?.bandColor || '#64748B' }]}>{score}</Text>
          <Text style={styles.outOf}>/ 100</Text>
        </View>
      </View>

      <View style={[styles.band, { backgroundColor: scoreData?.bandColor || '#64748B' }]}>
        <Text style={styles.bandText}>
          {t(BAND_TRANSLATION_KEYS[scoreData?.band] || 'score.band_insufficient', {
            defaultValue: BAND_LABELS[scoreData?.band] || scoreData?.band || 'Not enough records'
          })}
        </Text>
      </View>

      <Text style={styles.disclaimer}>
        {t('score.estimate_disclaimer', {
          defaultValue: 'Internal SHG estimate from app records only; not an official CIBIL/bureau score or a lending decision.'
        })}
      </Text>

      <View style={styles.breakdown}>
        {Object.entries(scoreData?.breakdown || {}).map(([key, item]) => (
          <View key={key} style={styles.metric}>
            <View style={styles.metricLabelRow}>
              <Text style={styles.metricLabel}>
                {t(item.labelKey, { defaultValue: item.label })}
              </Text>
              <Text style={styles.metricValue}>{item.score}/{item.max}</Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${item.max > 0 ? Math.min(100, (item.score / item.max) * 100) : 0}%`,
                    backgroundColor: item.score / item.max >= 0.8 ? colors.primary : colors.accent
                  }
                ]}
              />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: 14,
    alignItems: 'center'
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 4 },
  title: { fontSize: 15, fontWeight: '900', color: colors.textPrimary },
  gauge: { width: 132, height: 132, alignItems: 'center', justifyContent: 'center', marginVertical: 6 },
  scoreLabel: { position: 'absolute', alignItems: 'center' },
  score: { fontSize: 32, fontWeight: '900' },
  outOf: { fontSize: 10, fontWeight: '800', color: '#94A3B8' },
  band: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, marginBottom: 8 },
  bandText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  disclaimer: { fontSize: 10, lineHeight: 15, color: '#64748B', textAlign: 'center', marginBottom: 12 },
  breakdown: { width: '100%', borderTopWidth: 1, borderTopColor: '#F1F5F9', paddingTop: 10, gap: 8 },
  metric: { width: '100%' },
  metricLabelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  metricLabel: { flex: 1, fontSize: 10, fontWeight: '700', color: '#475569' },
  metricValue: { fontSize: 10, fontWeight: '900', color: '#0F172A' },
  track: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 10, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 10 }
});
