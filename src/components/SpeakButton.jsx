import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { speak, stopSpeaking, triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

export default function SpeakButton({ text, ariaLabel = 'Read screen aloud', style }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const { i18n } = useTranslation();

  const handleToggle = () => {
    triggerHaptic('tap');
    if (isPlaying) {
      stopSpeaking();
      setIsPlaying(false);
      return;
    }

    if (!text) return;

    setIsPlaying(true);
    speak(text, {
      lang: i18n.language || 'hi',
      onEnd: () => setIsPlaying(false)
    });
  };

  return (
    <Pressable
      onPress={handleToggle}
      accessibilityRole="button"
      accessibilityLabel={ariaLabel}
      hitSlop={6}
      style={[
        tw.style(
          'h-8 w-8 rounded-full items-center justify-center',
          isPlaying ? 'bg-[#E8892B] shadow-md' : 'bg-slate-100 border border-slate-200'
        ),
        style
      ]}
    >
      {isPlaying ? (
        <VolumeX size={16} strokeWidth={2.2} color="#FFFFFF" />
      ) : (
        <Volume2 size={16} strokeWidth={2.2} color="#165A3E" />
      )}
    </Pressable>
  );
}
