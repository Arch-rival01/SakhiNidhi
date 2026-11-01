import React, { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Delete, Mic, MicOff, RotateCcw, Volume2 } from 'lucide-react-native';
import {
  triggerHaptic,
  startVoiceRecognition,
  stopVoiceRecognition,
  isVoiceRecognitionAvailable,
  speak,
  playChime
} from '../lib/voice';
import { useTranslation } from 'react-i18next';
import tw from '../lib/tw';

const pressScale = (pressed, scale) => (pressed ? { transform: [{ scale }] } : null);

/**
 * AmountKeypad: Large, tactile numeric keypad designed for rural users.
 * Supports quick chips (50, 100, 200, 500), speech recognition mic, and live currency words.
 */
export default function AmountKeypad({
  value = '',
  onChange,
  onConfirm,
  confirmLabel = 'पक्का करें (Confirm)',
  max = 100000
}) {
  const { t, i18n } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [speechFeedback, setSpeechFeedback] = useState('');

  useEffect(() => {
    return () => {
      stopVoiceRecognition();
    };
  }, []);

  const numValue = parseInt(value, 10) || 0;

  const handleDigit = (digit) => {
    playChime('tap');
    triggerHaptic('tap');
    const nextStr = value === '0' ? String(digit) : `${value}${digit}`;
    if (parseInt(nextStr, 10) <= max) {
      onChange(nextStr);
    }
  };

  const handleBackspace = () => {
    playChime('tap');
    triggerHaptic('tap');
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    playChime('tap');
    triggerHaptic('tap');
    onChange('');
    setSpeechFeedback('');
  };

  const formatAmountSpoken = (amt) => {
    const lang = i18n.language || 'hi';
    const num = Number(amt) || 0;
    const spokenMap = {
      hi: `${num} रुपये`,
      sat: `${num} ᱴᱟᱠᱟ`,
      ho: `${num} टका`,
      mun: `${num} टका`,
      en: `${num} rupees`
    };
    return { text: spokenMap[lang] || spokenMap.hi, lang };
  };

  const handleQuickChip = (chipAmount) => {
    playChime('coin');
    triggerHaptic('tap');
    onChange(String(chipAmount));
    const { text, lang } = formatAmountSpoken(chipAmount);
    speak(text, { lang });
  };

  // Convert amount to simple words
  const getAmountInWords = (num) => {
    if (!num) return 'शून्य रुपये (Zero Rupees)';
    if (num === 50) return 'पचास रुपये (Fifty)';
    if (num === 100) return 'एक सौ रुपये (One Hundred)';
    if (num === 200) return 'दो सौ रुपये (Two Hundred)';
    if (num === 500) return 'पाँच सौ रुपये (Five Hundred)';
    if (num === 1000) return 'एक हज़ार रुपये (One Thousand)';
    if (num === 2000) return 'दो हज़ार रुपये (Two Thousand)';
    if (num === 5000) return 'पाँच हज़ार रुपये (Five Thousand)';
    return `${num} रुपये (${num} Rupees)`;
  };

  const handleSpeakCurrentAmount = () => {
    playChime('coin');
    triggerHaptic('tap');
    const { text, lang } = formatAmountSpoken(numValue);
    speak(text, { lang });
  };

  const handleMicToggle = () => {
    if (isListening) {
      stopVoiceRecognition();
      setIsListening(false);
      setSpeechFeedback('');
      return;
    }

    setIsListening(true);
    setSpeechFeedback(t('meeting.listening', 'सुन रहे हैं... बोलिए'));
    triggerHaptic('tap');

    startVoiceRecognition({
      lang: i18n.language === 'en' ? 'en-IN' : 'hi-IN',
      onResult: ({ transcript, amount }) => {
        stopVoiceRecognition();
        setIsListening(false);
        if (amount) {
          onChange(String(amount));
          setSpeechFeedback(`पहचाना: ₹${amount}`);
          triggerHaptic('success');
          const { text, lang } = formatAmountSpoken(amount);
          setTimeout(() => {
            speak(text, { lang });
          }, 200);
        } else {
          setSpeechFeedback(`'${transcript}' नहीं समझा, बटन से दर्ज करें`);
          triggerHaptic('error');
        }
      },
      onError: (err) => {
        setIsListening(false);
        // Native build passes a message string; the web build passed an event with .error
        const code = typeof err === 'string' ? err : err && err.error;
        if (code === 'no-speech' || code === 'aborted') {
          setSpeechFeedback('');
        } else if (typeof err === 'string' && err && !isVoiceRecognitionAvailable()) {
          // e.g. Expo Go: no native speech module -> explain why and point to the keypad
          setSpeechFeedback(`माइक शुरू नहीं हुआ, बटन का उपयोग करें (${err})`);
        } else {
          setSpeechFeedback('माइक शुरू नहीं हुआ, बटन का उपयोग करें');
        }
      },
      onEnd: () => {
        setIsListening(false);
      }
    });
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'backspace'];
  // 3-column grid: flex-wrap with gap-3; basis 30% + grow gives exactly 3 equal keys per row
  const keyCell = { flexBasis: '30%', flexGrow: 1 };

  return (
    <View style={tw`w-full items-center`}>
      {/* Big Display Window */}
      <View style={tw`w-full bg-white border-2 border-emerald-600/30 rounded-3xl p-4 shadow-sm mb-4 items-center`}>
        <Text style={tw`text-xs font-bold text-slate-500 mb-1 text-center`}>
          {t('meeting.entered_amount', 'दर्ज राशि')}
        </Text>
        <View style={tw`flex-row items-center justify-center gap-2`}>
          <Text style={tw`text-3xl text-emerald-700 font-bold`}>₹</Text>
          <Text style={tw`text-4xl font-black text-emerald-900 tracking-tight`}>{value || '0'}</Text>
          <Pressable
            onPress={handleSpeakCurrentAmount}
            accessibilityRole="button"
            accessibilityLabel="राशि सुनें (Hear Amount)"
            hitSlop={6}
            style={({ pressed }) =>
              tw.style('p-2 rounded-full ml-1 shadow-sm', pressed ? 'bg-emerald-100' : 'bg-emerald-50')
            }
          >
            <Volume2 size={20} color="#047857" />
          </Pressable>
        </View>
        <Text style={tw`text-sm font-bold text-emerald-800 mt-1 min-h-[22px] text-center`}>
          {getAmountInWords(numValue)}
        </Text>

        {speechFeedback ? (
          <View style={tw`self-stretch bg-amber-50 rounded-lg py-1 px-2 mt-2`}>
            <Text style={tw`text-xs font-semibold text-amber-700 text-center`}>{speechFeedback}</Text>
          </View>
        ) : null}
      </View>

      {/* Quick Cash Chips */}
      <View style={tw`flex-row gap-2 w-full mb-4`}>
        {[50, 100, 200, 500].map((chip) => {
          const active = numValue === chip;
          return (
            <Pressable
              key={chip}
              onPress={() => handleQuickChip(chip)}
              accessibilityRole="button"
              style={({ pressed }) => [
                tw.style(
                  'flex-1 min-h-[48px] rounded-xl items-center justify-center border',
                  active
                    ? 'bg-[#1B6B4A] border-[#1B6B4A] shadow'
                    : pressed
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-white border-emerald-200'
                ),
                pressScale(pressed, 0.94)
              ]}
            >
              <Text style={tw.style('font-extrabold text-lg', active ? 'text-white' : 'text-[#1B6B4A]')}>
                {`+₹${chip}`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Numeric Keypad Grid */}
      <View style={tw`flex-row flex-wrap gap-3 w-full mb-4`}>
        {keys.map((k) => {
          if (k === 'clear') {
            return (
              <Pressable
                key="clear"
                onPress={handleClear}
                accessibilityRole="button"
                style={({ pressed }) => [
                  tw.style(
                    'min-h-[62px] rounded-2xl items-center justify-center border border-slate-200 shadow-sm',
                    pressed ? 'bg-slate-200' : 'bg-slate-100'
                  ),
                  keyCell,
                  pressScale(pressed, 0.93)
                ]}
              >
                <RotateCcw size={20} color="#334155" style={tw`mb-0.5`} />
                <Text style={tw`text-slate-700 font-bold text-base`}>Clear</Text>
              </Pressable>
            );
          }

          if (k === 'backspace') {
            return (
              <Pressable
                key="backspace"
                onPress={handleBackspace}
                accessibilityRole="button"
                style={({ pressed }) => [
                  tw.style(
                    'min-h-[62px] rounded-2xl items-center justify-center border border-amber-200 shadow-sm',
                    pressed ? 'bg-amber-100' : 'bg-amber-50'
                  ),
                  keyCell,
                  pressScale(pressed, 0.93)
                ]}
              >
                <Delete size={20} color="#92400E" />
                <Text style={tw`text-[11px] font-bold text-amber-800`}>{t('meeting.clear_btn', 'हटाएं')}</Text>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={k}
              onPress={() => handleDigit(k)}
              accessibilityRole="button"
              style={({ pressed }) => [
                tw.style(
                  'min-h-[64px] rounded-2xl items-center justify-center border-2 border-slate-200 shadow-sm',
                  pressed ? 'bg-slate-100' : 'bg-white'
                ),
                keyCell,
                pressScale(pressed, 0.92)
              ]}
            >
              <Text style={tw`text-slate-800 font-black text-2xl`}>{k}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Voice Mic Button - Always visible with label on all screen sizes */}
      <View style={tw`w-full flex-row gap-2.5`}>
        <Pressable
          onPress={handleMicToggle}
          accessibilityRole="button"
          style={({ pressed }) => [
            tw.style(
              'min-h-[56px] px-3.5 rounded-2xl flex-row items-center justify-center gap-1.5 border-2 flex-shrink-0',
              isListening
                ? 'bg-rose-600 border-rose-700'
                : pressed
                ? 'bg-emerald-100 border-emerald-300'
                : 'bg-emerald-50 border-emerald-300'
            ),
            pressScale(pressed, 0.95)
          ]}
        >
          {isListening ? <MicOff size={20} color="#FFFFFF" /> : <Mic size={20} color="#047857" />}
          <Text numberOfLines={1} style={tw.style('font-black text-xs', isListening ? 'text-white' : 'text-emerald-900')}>
            {isListening ? t('meeting.speak_amount_stop', 'रुकें') : t('meeting.speak_amount_mic', 'बोलकर बताएं')}
          </Text>
        </Pressable>

        {onConfirm ? (
          <Pressable
            disabled={numValue <= 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: numValue <= 0 }}
            onPress={() => {
              triggerHaptic('success');
              onConfirm(numValue);
            }}
            style={({ pressed }) => [
              tw.style(
                'flex-1 min-h-[56px] rounded-2xl flex-row items-center justify-center gap-1.5 shadow-md',
                pressed ? 'bg-[#124933]' : 'bg-[#165A3E]',
                numValue <= 0 && 'opacity-50'
              ),
              pressScale(pressed, 0.96)
            ]}
          >
            <Text numberOfLines={2} style={tw`text-white font-black text-sm text-center`}>
              {confirmLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
