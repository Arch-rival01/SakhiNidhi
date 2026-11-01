import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, ScrollView } from 'react-native';
import { Users, Volume2, ShieldCheck, Landmark, ChevronRight, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { speak, stopSpeaking, triggerHaptic } from '../lib/voice';
import { localStore } from '../lib/storage';
import tw from '../lib/tw';
import BigButton from './BigButton';

/**
 * TutorialModal: 4 swipeable/clickable cards with icons and voice narration, skippable, shown once.
 */
export default function TutorialModal({ isOpen, onClose }) {
  const { t, i18n } = useTranslation();
  const [currentSlide, setCurrentSlide] = useState(0);

  const slides = [
    {
      id: 0,
      titleKey: 'tutorial.card1_title',
      descKey: 'tutorial.card1_desc',
      icon: Users,
      color: 'bg-emerald-600',
      spoken: `${t('tutorial.card1_title')}। ${t('tutorial.card1_desc')}`
    },
    {
      id: 1,
      titleKey: 'tutorial.card2_title',
      descKey: 'tutorial.card2_desc',
      icon: Volume2,
      color: 'bg-[#E8892B]',
      spoken: `${t('tutorial.card2_title')}। ${t('tutorial.card2_desc')}`
    },
    {
      id: 2,
      titleKey: 'tutorial.card3_title',
      descKey: 'tutorial.card3_desc',
      icon: ShieldCheck,
      color: 'bg-teal-700',
      spoken: `${t('tutorial.card3_title')}। ${t('tutorial.card3_desc')}`
    },
    {
      id: 3,
      titleKey: 'tutorial.card4_title',
      descKey: 'tutorial.card4_desc',
      icon: Landmark,
      color: 'bg-blue-600',
      spoken: `${t('tutorial.card4_title')}। ${t('tutorial.card4_desc')}`
    }
  ];

  useEffect(() => {
    if (isOpen) {
      speak(slides[currentSlide].spoken, {
        lang: i18n.language || 'hi'
      });
    }
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, currentSlide]);

  if (!isOpen) return null;

  const current = slides[currentSlide];
  const Icon = current.icon;

  const handleNext = () => {
    triggerHaptic('tap');
    if (currentSlide < slides.length - 1) {
      setCurrentSlide(currentSlide + 1);
    } else {
      handleComplete();
    }
  };

  const handleComplete = () => {
    stopSpeaking();
    localStore.setItem('sakhinidhi_tutorial_seen', 'true');
    onClose();
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={!!isOpen}
      onRequestClose={handleComplete}
      statusBarTranslucent
    >
      <View style={tw`flex-1 bg-black/75`}>
        <ScrollView
          contentContainerStyle={tw`flex-grow items-center justify-center p-4`}
          keyboardShouldPersistTaps="handled"
        >
          <View style={tw`relative w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl items-center`}>
            {/* Skip button top right */}
            <Pressable
              onPress={handleComplete}
              accessibilityRole="button"
              hitSlop={6}
              style={tw`absolute top-4 right-4 p-2 flex-row items-center gap-1 rounded-full z-10`}
            >
              {({ pressed }) => (
                <>
                  <Text style={tw.style('text-sm font-bold', pressed ? 'text-slate-700' : 'text-slate-400')}>
                    {t('tutorial.skip')}
                  </Text>
                  <X size={16} color={pressed ? '#334155' : '#94A3B8'} />
                </>
              )}
            </Pressable>

            {/* Big Icon Circle */}
            <View
              key={current.id}
              style={tw.style('w-28 h-28 rounded-full items-center justify-center shadow-lg my-6', current.color)}
            >
              <Icon size={56} strokeWidth={2.3} color="#FFFFFF" />
            </View>

            {/* Text Content */}
            <Text style={tw`font-black text-2xl text-slate-800 mb-2 leading-tight text-center`}>
              {t(current.titleKey)}
            </Text>
            <Text style={tw`text-base font-semibold text-slate-600 mb-6 max-w-xs text-center`}>
              {t(current.descKey)}
            </Text>

            {/* Voice replay button */}
            <Pressable
              onPress={() => speak(current.spoken, { lang: i18n.language || 'hi' })}
              accessibilityRole="button"
              style={tw`flex-row items-center gap-2 bg-[#1B6B4A]/10 px-3 py-1.5 rounded-full mb-6`}
            >
              <Volume2 size={16} color="#1B6B4A" />
              <Text style={tw`text-xs font-bold text-[#1B6B4A]`}>दोबारा सुनें (Listen again)</Text>
            </Pressable>

            {/* Progress Dots */}
            <View style={tw`flex-row gap-2 mb-6`}>
              {slides.map((s, idx) => (
                <Pressable
                  key={s.id}
                  onPress={() => setCurrentSlide(idx)}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={tw.style(
                    'h-2.5 rounded-full',
                    currentSlide === idx ? 'w-8 bg-[#1B6B4A]' : 'w-2.5 bg-slate-200'
                  )}
                />
              ))}
            </View>

            {/* Primary Action Button */}
            <BigButton onClick={handleNext} icon={ChevronRight}>
              {currentSlide === slides.length - 1 ? t('tutorial.get_started') : t('common.next')}
            </BigButton>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
