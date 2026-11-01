import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Volume2, Sparkles } from 'lucide-react-native';
import { speak, triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

/**
 * Soft blurred light (web: rounded-full bg-<color>/<a> blur-xl/2xl), drawn as a radial fade.
 */
function Glow({ id, color, opacity, size, style }) {
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={id} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="0.55" stopColor={color} stopOpacity={opacity * 0.85} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/**
 * StatCard: Visually stunning hero card with deep forest green gradient and gold accents.
 */
export default function StatCard({
  title,
  value,
  subvalue,
  icon: Icon,
  // eslint-disable-next-line no-unused-vars
  variant = 'forest', // 'forest' | 'turmeric' | 'money-out'
  speakText,
  onClick
}) {
  const handleSpeak = () => {
    triggerHaptic('tap');
    if (speakText) {
      speak(speakText);
    }
  };

  return (
    <Pressable
      onPress={onClick}
      disabled={!onClick}
      style={({ pressed }) => [
        tw`relative w-full rounded-3xl shadow-xl bg-[#1B6B4A]`,
        onClick && pressed && { transform: [{ scale: 0.985 }] }
      ]}
    >
      <View style={tw`w-full rounded-3xl p-6 overflow-hidden border-2 border-emerald-600/30`}>
        {/* bg-gradient-to-br from-[#0F4C35] via-[#1B6B4A] to-[#124933] */}
        <LinearGradient
          pointerEvents="none"
          colors={['#0F4C35', '#1B6B4A', '#124933']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={tw`absolute inset-0`}
        />

        {/* Decorative ambient background blur lights */}
        <Glow id="statGlowTop" color="#E8892B" opacity={0.2} size={176} style={{ top: -48, right: -48 }} />
        <Glow id="statGlowBottom" color="#34D399" opacity={0.1} size={160} style={{ bottom: -48, left: -48 }} />

        {/* Decorative Tribal Pattern Overlay */}
        <View pointerEvents="none" style={tw`absolute top-0 right-0 w-32 h-32 opacity-5`}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100">
            <Circle cx="50" cy="50" r="40" stroke="white" strokeWidth="4" fill="none" />
            <Path d="M50 10 L50 90 M10 50 L90 50 M22 22 L78 78 M22 78 L78 22" stroke="white" strokeWidth="2" />
          </Svg>
        </View>

        {/* Card Header */}
        <View style={tw`flex-row items-center justify-between w-full mb-3 z-10`}>
          <View style={tw`flex-row items-center gap-2 flex-shrink`}>
            <View style={tw`w-2.5 h-2.5 rounded-full bg-[#E8892B]`} />
            <Text style={tw`text-xs font-extrabold tracking-wide uppercase text-emerald-200 flex-shrink`}>
              {title}
            </Text>
          </View>

          {speakText ? (
            <Pressable
              onPress={handleSpeak}
              accessibilityRole="button"
              accessibilityLabel="बोलकर सुनें"
              style={({ pressed }) =>
                tw.style(
                  'min-h-[42px] px-3 rounded-full flex-row items-center gap-1.5 border border-white/20 shadow-sm',
                  pressed ? 'bg-white/30' : 'bg-white/15'
                )
              }
            >
              <Volume2 size={16} color="#FCD34D" />
            </Pressable>
          ) : null}
        </View>

        {/* Large Value Display */}
        <View style={tw`flex-row items-baseline gap-2 z-10 my-1`}>
          <Text style={tw`text-4xl font-black tracking-tight text-white`}>
            {value}
          </Text>
          {Icon ? <Icon size={28} color="#FCD34D" style={{ opacity: 0.9 }} /> : null}
        </View>

        {/* Subvalue pill */}
        {subvalue ? (
          <View style={tw`z-10 mt-3 pt-3 border-t border-emerald-500/30 flex-row items-center justify-between`}>
            <Text numberOfLines={1} style={tw`text-xs font-semibold text-emerald-100 max-w-[85%]`}>
              {subvalue}
            </Text>
            <View style={tw`flex-row items-center gap-1`}>
              <Sparkles size={14} color="#FCD34D" />
              <Text style={tw`text-amber-300 text-xs font-black uppercase tracking-wider`}>Safe</Text>
            </View>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
