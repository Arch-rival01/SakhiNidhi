import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Check, X, ShieldAlert } from 'lucide-react-native';
import { triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

/**
 * MemberAvatar: Fully responsive, tactile card with status badges.
 */
export default function MemberAvatar({
  name = '',
  // eslint-disable-next-line no-unused-vars
  phone = '',
  role = 'member',
  avatarColor = '#165A3E',
  selected = false,
  status = null, // 'present' | 'absent' | 'overdue' | null
  // eslint-disable-next-line no-unused-vars
  savingsDone = false,
  amountDisplay = null,
  onClick
}) {
  const getInitials = (n) => {
    if (!n) return '?';
    const parts = n.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return n.substring(0, 2).toUpperCase();
  };

  const handleClick = () => {
    triggerHaptic('tap');
    if (onClick) onClick();
  };

  const isPresent = status === 'present';
  const isAbsent = status === 'absent';
  const isOverdue = status === 'overdue';
  const hasAmount = amountDisplay !== null && Number(amountDisplay) > 0;

  const badge = 'absolute top-1.5 right-1.5 w-5 h-5 rounded-full items-center justify-center shadow-sm z-10';

  return (
    <Pressable
      onPress={handleClick}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        tw.style(
          'relative w-full items-center justify-between p-2 rounded-2xl min-h-[110px]',
          selected
            ? 'bg-emerald-50 shadow-sm border-[3px] border-[#165A3E]' // web: ring-2 + 1px border
            : hasAmount
            ? 'bg-emerald-50/70 border-2 border-emerald-500 shadow-sm'
            : isPresent
            ? 'bg-white border-2 border-emerald-400 shadow-sm'
            : isAbsent
            ? 'bg-rose-50/40 border border-rose-300 opacity-60'
            : 'bg-white border border-slate-200 shadow-sm'
        ),
        pressed && { transform: [{ scale: 0.95 }] }
      ]}
    >
      {/* Main Avatar Bubble */}
      <View style={tw`items-center w-full`}>
        <View
          style={[
            tw`w-11 h-11 rounded-full items-center justify-center shadow-sm mb-1 border-2 border-white flex-shrink-0`,
            { backgroundColor: avatarColor }
          ]}
        >
          <Text style={tw`font-black text-white text-sm`}>{getInitials(name)}</Text>
        </View>

        {/* Member Name */}
        <Text
          numberOfLines={1}
          style={tw`font-extrabold text-slate-800 text-[12px] leading-tight text-center w-full px-0.5`}
        >
          {name}
        </Text>

        {/* Role Pill */}
        {role === 'leader' ? (
          <View style={tw`bg-emerald-100/90 border border-emerald-200 px-1.5 rounded-md mt-0.5`}>
            <Text style={tw`text-[9px] font-black text-[#165A3E] uppercase tracking-wide`}>Leader</Text>
          </View>
        ) : null}
        {role === 'treasurer' ? (
          <View style={tw`bg-amber-100/90 border border-amber-200 px-1.5 rounded-md mt-0.5`}>
            <Text style={tw`text-[9px] font-black text-[#E8892B] uppercase tracking-wide`}>Sakhi</Text>
          </View>
        ) : null}
      </View>

      {/* Amount Pill */}
      {amountDisplay !== null ? (
        <View style={tw`w-full mt-1.5 items-center justify-center`}>
          <View style={tw`bg-emerald-100/90 border border-emerald-300/80 px-2 py-0.5 rounded-full shadow-sm max-w-full`}>
            <Text numberOfLines={1} style={tw`font-black text-xs text-emerald-900`}>
              {`₹${amountDisplay}`}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Top Status Corner Badges (rendered last so they sit above the content) */}
      {isPresent && !hasAmount ? (
        <View style={tw.style(badge, 'bg-emerald-600')}>
          <Check size={14} strokeWidth={3} color="#FFFFFF" />
        </View>
      ) : null}
      {hasAmount ? (
        <View style={tw.style(badge, 'bg-emerald-700')} accessibilityLabel="Savings Recorded">
          <Check size={14} strokeWidth={3} color="#FFFFFF" />
        </View>
      ) : null}
      {isAbsent ? (
        <View style={tw.style(badge, 'bg-rose-600')}>
          <X size={14} strokeWidth={3} color="#FFFFFF" />
        </View>
      ) : null}
      {isOverdue ? (
        <View style={tw.style(badge, 'bg-amber-500')}>
          <ShieldAlert size={12} color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}
