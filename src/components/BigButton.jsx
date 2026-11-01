import React from 'react';
import { Pressable, Text } from 'react-native';
import { triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

const VARIANTS = {
  primary: { box: 'bg-[#165A3E] shadow-sm', pressed: 'bg-[#0c3324]', text: 'text-white', icon: '#FFFFFF' },
  turmeric: { box: 'bg-[#E8892B] shadow-sm', pressed: 'bg-[#b45309]', text: 'text-white', icon: '#FFFFFF' },
  danger: { box: 'bg-rose-600 shadow-sm', pressed: 'bg-rose-800', text: 'text-white', icon: '#FFFFFF' },
  secondary: { box: 'bg-white border border-slate-300', pressed: 'bg-slate-100', text: 'text-slate-800', icon: '#1E293B' },
  ghost: { box: 'bg-transparent', pressed: 'bg-[#165A3E]/20', text: 'text-[#165A3E]', icon: '#165A3E' }
};

/**
 * BigButton: 52px+ tap target, accessible, tactile feedback, low-literacy friendly.
 * `style` / `textStyle` replace the web `className` override.
 */
export default function BigButton({
  children,
  onClick,
  onPress,
  icon: Icon,
  variant = 'primary', // 'primary' | 'secondary' | 'turmeric' | 'danger' | 'ghost'
  disabled = false,
  fullWidth = true,
  style,
  textStyle
}) {
  const v = VARIANTS[variant] || VARIANTS.primary;

  const handlePress = (e) => {
    if (disabled) return;
    triggerHaptic('tap');
    const handler = onPress || onClick;
    if (handler) handler(e);
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        tw.style(
          'min-h-[52px] px-5 py-3 rounded-2xl flex-row items-center justify-center gap-2.5',
          fullWidth && 'w-full',
          v.box,
          pressed && !disabled && v.pressed,
          disabled && 'opacity-50'
        ),
        pressed && !disabled && { transform: [{ scale: 0.97 }] },
        style
      ]}
    >
      {Icon && <Icon size={20} strokeWidth={2.3} color={v.icon} />}
      <Text numberOfLines={1} style={[tw.style('font-black text-base', v.text), textStyle]}>
        {children}
      </Text>
    </Pressable>
  );
}
