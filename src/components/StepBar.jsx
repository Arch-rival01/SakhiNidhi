import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Users, PiggyBank, HandCoins, FileCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import tw from '../lib/tw';

/**
 * StepBar: Visual step progress with recognizable tribal/finance icons.
 */
export default function StepBar({
  currentStep = 1,
  totalSteps = 4,
  steps = [
    { id: 1, key: 'step_attendance', icon: Users },
    { id: 2, key: 'step_savings', icon: PiggyBank },
    { id: 3, key: 'step_repayments', icon: HandCoins },
    { id: 4, key: 'step_summary', icon: FileCheck },
  ],
  onStepClick
}) {
  const { t } = useTranslation();
  const progress = steps.length > 1 ? (currentStep - 1) / (steps.length - 1) : 0;

  return (
    <View style={tw`w-full bg-white border border-slate-200/80 rounded-2xl p-2 shadow-sm mb-4`}>
      <View style={tw`flex-row items-start justify-between`}>
        {/* Track Line (behind the step circles, at circle centre height) */}
        <View style={tw`absolute left-9 right-9 top-[17px] h-1 bg-slate-200`} />
        <View style={tw`absolute left-9 right-9 top-[17px] h-1`}>
          <View style={[tw`h-1 bg-[#165A3E]`, { width: `${progress * 100}%` }]} />
        </View>

        {steps.map((s) => {
          const Icon = s.icon;
          const isActive = currentStep === s.id;
          const isCompleted = currentStep > s.id;

          return (
            <Pressable
              key={s.id}
              disabled={!onStepClick || (!isCompleted && !isActive)}
              onPress={() => onStepClick && onStepClick(s.id)}
              style={tw`items-center flex-1`}
            >
              <View
                style={tw.style(
                  'w-9 h-9 rounded-full items-center justify-center shadow-sm',
                  isActive
                    ? 'bg-[#165A3E] border-4 border-[#165A3E]/20'
                    : isCompleted
                    ? 'bg-emerald-600'
                    : 'bg-white border-2 border-slate-300'
                )}
              >
                <Icon size={16} strokeWidth={2.2} color={isActive || isCompleted ? '#FFFFFF' : '#94A3B8'} />
              </View>
              <Text
                numberOfLines={1}
                style={tw.style(
                  'text-[10px] font-bold mt-1 text-center max-w-[70px]',
                  isActive ? 'text-[#165A3E]' : isCompleted ? 'text-slate-700' : 'text-slate-400'
                )}
              >
                {t(`meeting.${s.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
