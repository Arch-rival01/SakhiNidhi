import React from 'react';
import { View, Text } from 'react-native';
import { Clock } from 'lucide-react-native';
import BigButton from './BigButton';
import tw from '../lib/tw';

/**
 * EmptyState: Friendly empty illustration with single clear primary action.
 */
export default function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon: Icon = Clock
}) {
  return (
    <View style={tw`w-full items-center justify-center p-8 bg-white/70 rounded-3xl border-2 border-dashed border-slate-300 my-4`}>
      <View style={tw`w-20 h-20 rounded-full bg-emerald-50 items-center justify-center mb-4`}>
        <Icon size={40} strokeWidth={2} color="#1B6B4A" />
      </View>

      <Text style={tw`font-extrabold text-xl text-slate-800 mb-1 text-center`}>
        {title}
      </Text>

      {description ? (
        <Text style={tw`text-sm font-medium text-slate-500 max-w-xs mb-6 text-center`}>
          {description}
        </Text>
      ) : null}

      {actionLabel && onAction ? (
        <View style={tw`w-full max-w-xs`}>
          <BigButton onClick={onAction}>
            {actionLabel}
          </BigButton>
        </View>
      ) : null}
    </View>
  );
}
