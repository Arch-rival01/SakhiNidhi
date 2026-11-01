import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

// Web: shadow-[0_8px_25px_-5px_rgba(r,g,b,a)]
const tintedShadow = (color, opacity) => ({
  shadowColor: color,
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: opacity,
  shadowRadius: 12.5,
  elevation: 4
});

const SCHEMES = {
  forest: {
    // bg-gradient-to-br from-white via-emerald-50/40 to-emerald-100/30
    cardBg: ['#FFFFFF', 'rgba(236,253,245,0.4)', 'rgba(209,250,229,0.3)'],
    border: 'border-emerald-600/25',
    borderPressed: 'border-[#1B6B4A]',
    iconContainer: null, // solid bg-[#1B6B4A]
    iconBg: 'bg-[#1B6B4A]',
    titleColor: 'text-[#0F4C35]',
    shadow: tintedShadow('#1B6B4A', 0.12)
  },
  turmeric: {
    cardBg: ['#FFFFFF', 'rgba(255,251,235,0.5)', 'rgba(255,237,213,0.3)'],
    border: 'border-amber-500/30',
    borderPressed: 'border-[#E8892B]',
    iconContainer: ['#E8892B', '#d97706'],
    iconBg: 'bg-[#E8892B]',
    titleColor: 'text-[#92400e]',
    shadow: tintedShadow('#E8892B', 0.15)
  },
  'money-out': {
    cardBg: ['#FFFFFF', 'rgba(255,241,242,0.5)', 'rgba(254,226,226,0.3)'],
    border: 'border-rose-400/30',
    borderPressed: 'border-red-500',
    iconContainer: ['#D94E34', '#b91c1c'],
    iconBg: 'bg-[#D94E34]',
    titleColor: 'text-[#991b1b]',
    shadow: tintedShadow('#D94E34', 0.12)
  },
  default: {
    cardBg: ['#FFFFFF', 'rgba(239,246,255,0.5)', 'rgba(224,231,255,0.3)'],
    border: 'border-blue-400/30',
    borderPressed: 'border-blue-600',
    iconContainer: ['#2563EB', '#4338CA'],
    iconBg: 'bg-blue-600',
    titleColor: 'text-blue-950',
    shadow: tintedShadow('#2563EB', 0.12)
  }
};

/**
 * IconTile: Visually rich 3D tactile tile with dual-tone gradients and smooth micro-interactions.
 * `style` replaces the web `className` override (className is accepted and ignored).
 */
export default function IconTile({
  title,
  subtitle,
  icon: Icon,
  badge,
  badgeColor = 'bg-[#1B6B4A]',
  color = 'forest', // 'forest' | 'turmeric' | 'money-in' | 'money-out' | 'blue'
  onClick,
  onPress,
  // eslint-disable-next-line no-unused-vars
  className = '',
  style
}) {
  const scheme = SCHEMES[color] || SCHEMES.default;

  const handleClick = (e) => {
    triggerHaptic('tap');
    const handler = onClick || onPress;
    if (handler) handler(e);
  };

  return (
    <Pressable
      onPress={handleClick}
      accessibilityRole="button"
      style={({ pressed }) => [
        tw.style(
          'relative w-full rounded-3xl border-2 bg-white min-h-[135px]',
          pressed ? scheme.borderPressed : scheme.border
        ),
        scheme.shadow,
        pressed && { transform: [{ scale: 0.95 }] },
        style
      ]}
    >
      {/* Background gradient + ambient accent circle (clipped to the card's rounded corners) */}
      <View pointerEvents="none" style={[tw`absolute inset-0 overflow-hidden`, { borderRadius: 22 }]}>
        <LinearGradient
          colors={scheme.cardBg}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={tw`absolute inset-0`}
        />
        <View style={tw`absolute top-0 right-0 w-24 h-24 rounded-bl-full bg-white/40`} />
      </View>

      <View style={tw`flex-grow p-5 justify-between`}>
        {/* Top row: Icon + optional badge */}
        <View style={tw`flex-row items-center justify-between w-full mb-3 z-10`}>
          {scheme.iconContainer ? (
            <LinearGradient
              colors={scheme.iconContainer}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={tw`w-14 h-14 rounded-2xl items-center justify-center shadow-md`}
            >
              {Icon ? <Icon size={32} strokeWidth={2.3} color="#FFFFFF" /> : null}
            </LinearGradient>
          ) : (
            <View style={tw.style('w-14 h-14 rounded-2xl items-center justify-center shadow-md', scheme.iconBg)}>
              {Icon ? <Icon size={32} strokeWidth={2.3} color="#FFFFFF" /> : null}
            </View>
          )}

          {badge ? (
            <View style={tw.style('px-3 py-1 rounded-full shadow-sm', badgeColor)}>
              <Text style={tw`text-[11px] font-black text-white tracking-wide uppercase`}>{badge}</Text>
            </View>
          ) : null}
        </View>

        {/* Bottom text */}
        <View style={tw`z-10`}>
          <Text style={tw.style('font-black text-xl leading-tight mb-1 tracking-tight', scheme.titleColor)}>
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={tw`text-xs font-bold text-slate-600`}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
