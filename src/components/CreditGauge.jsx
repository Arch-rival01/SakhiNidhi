import React from 'react';
import { View, Text } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Award } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import tw from '../lib/tw';

/**
 * CreditGauge: Clean, high-contrast 0-100 visual score gauge with transparent breakdown.
 */
export default function CreditGauge({ scoreData }) {
  const { t } = useTranslation();

  const totalScore = scoreData?.totalScore || 78;
  const band = scoreData?.band || 'Good';
  const bandColor = scoreData?.bandColor || '#165A3E';
  const breakdown = scoreData?.breakdown || {};

  const getBandText = () => {
    switch (band) {
      case 'Excellent': return t('score.band_excellent');
      case 'Good': return t('score.band_good');
      case 'Fair': return t('score.band_fair');
      case 'Weak': return t('score.band_weak');
      default: return band;
    }
  };

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (totalScore / 100) * circumference;

  return (
    <View style={tw`w-full bg-white rounded-2xl p-5 border border-slate-200 shadow-sm items-center`}>
      <View style={tw`flex-row items-center gap-1.5 mb-2`}>
        <Award size={20} color="#E8892B" />
        <Text style={tw`font-extrabold text-lg text-slate-800`}>
          {t('score.title')}
        </Text>
      </View>

      {/* Circular SVG Gauge (rotated -90deg so the arc starts at 12 o'clock) */}
      <View style={tw`relative w-36 h-36 items-center justify-center my-1`}>
        <View style={[tw`absolute inset-0`, { transform: [{ rotate: '-90deg' }] }]}>
          <Svg width="100%" height="100%" viewBox="0 0 140 140">
            <Circle
              cx="70"
              cy="70"
              r={radius}
              stroke="#E2E8F0"
              strokeWidth="11"
              fill="transparent"
            />
            <Circle
              cx="70"
              cy="70"
              r={radius}
              stroke={bandColor}
              strokeWidth="11"
              fill="transparent"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
            />
          </Svg>
        </View>

        <View style={tw`absolute inset-0 items-center justify-center`}>
          <Text style={[tw`text-3xl font-black tracking-tight text-center`, { color: bandColor }]}>
            {totalScore}
          </Text>
          <Text style={tw`text-[10px] font-bold text-slate-400 uppercase tracking-wider text-center`}>
            / 100
          </Text>
        </View>
      </View>

      {/* Band Badge */}
      <View style={[tw`px-3 py-1 rounded-full shadow-sm mt-1 mb-4`, { backgroundColor: bandColor }]}>
        <Text style={tw`text-white font-extrabold text-xs`}>{getBandText()}</Text>
      </View>

      {/* 6 Transparent Criteria Breakdown */}
      <View style={tw`w-full gap-2 pt-3 border-t border-slate-100`}>
        {Object.entries(breakdown).map(([key, item]) => {
          const ratio = item.score / item.max;
          return (
            <View key={key} style={tw`w-full`}>
              <View style={tw`flex-row justify-between items-center mb-1`}>
                <Text style={tw`text-xs font-bold text-slate-700 flex-shrink`}>{t(item.labelKey)}</Text>
                <Text style={tw`text-xs font-extrabold text-slate-900`}>{`${item.score} / ${item.max}`}</Text>
              </View>
              <View style={tw`w-full h-2 bg-slate-100 rounded-full overflow-hidden`}>
                <View
                  style={[
                    tw`h-full rounded-full`,
                    {
                      width: `${ratio * 100}%`,
                      backgroundColor: ratio >= 0.8 ? '#165A3E' : ratio >= 0.5 ? '#E8892B' : '#EF4444'
                    }
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
