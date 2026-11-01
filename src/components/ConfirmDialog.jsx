import React, { useEffect } from 'react';
import { View, Text, Pressable, Modal, ScrollView } from 'react-native';
import { Check, X, AlertTriangle, Volume2 } from 'lucide-react-native';
import { triggerHaptic, speak } from '../lib/voice';
import tw from '../lib/tw';

/**
 * ConfirmDialog: Big YES / NO icon dialog for low-literacy users.
 */
export default function ConfirmDialog({
  isOpen,
  title,
  description,
  voicePrompt,
  confirmText = 'हाँ (Yes)',
  cancelText = 'नहीं (No)',
  onConfirm,
  onCancel,
  // eslint-disable-next-line no-unused-vars
  variant = 'warning'
}) {
  useEffect(() => {
    if (isOpen && voicePrompt) {
      speak(voicePrompt);
    }
  }, [isOpen, voicePrompt]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    triggerHaptic('success');
    onConfirm();
  };

  const handleCancel = () => {
    triggerHaptic('tap');
    onCancel();
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={!!isOpen}
      onRequestClose={handleCancel}
      statusBarTranslucent
    >
      <View style={tw`flex-1 bg-black/60`}>
        <ScrollView
          contentContainerStyle={tw`flex-grow items-center justify-center p-4`}
          keyboardShouldPersistTaps="handled"
        >
          <View style={tw`w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border-2 border-slate-100 items-center`}>
            {/* Top Icon */}
            <View style={tw`w-20 h-20 rounded-full bg-amber-100 items-center justify-center mb-4`}>
              <AlertTriangle size={40} color="#B45309" />
            </View>

            <Text style={tw`font-black text-2xl text-slate-800 mb-2 leading-snug text-center`}>
              {title}
            </Text>

            {description ? (
              <Text style={tw`text-base text-slate-600 mb-6 font-medium text-center`}>
                {description}
              </Text>
            ) : null}

            {voicePrompt ? (
              <Pressable
                onPress={() => speak(voicePrompt)}
                accessibilityRole="button"
                style={tw`mb-6 flex-row items-center gap-2 bg-[#1B6B4A]/10 px-3 py-1.5 rounded-full`}
              >
                <Volume2 size={16} color="#1B6B4A" />
                <Text style={tw`text-sm font-bold text-[#1B6B4A]`}>आवाज में सुनें</Text>
              </Pressable>
            ) : null}

            {/* Big YES / NO Grid */}
            <View style={tw`flex-row gap-4 w-full`}>
              <Pressable
                onPress={handleCancel}
                accessibilityRole="button"
                style={({ pressed }) => [
                  tw.style(
                    'flex-1 min-h-[64px] rounded-2xl items-center justify-center gap-1 border-2 border-slate-200',
                    pressed ? 'bg-slate-200' : 'bg-slate-100'
                  ),
                  pressed && { transform: [{ scale: 0.94 }] }
                ]}
              >
                <X size={24} color="#64748B" strokeWidth={3} />
                <Text style={tw`text-slate-700 font-bold text-lg text-center`}>{cancelText}</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirm}
                accessibilityRole="button"
                style={({ pressed }) => [
                  tw.style(
                    'flex-1 min-h-[64px] rounded-2xl items-center justify-center gap-1 border-b-4 border-[#124933] shadow-md',
                    pressed ? 'bg-[#155339]' : 'bg-[#1B6B4A]'
                  ),
                  pressed && { transform: [{ scale: 0.94 }] }
                ]}
              >
                <Check size={24} color="#FFF9F0" strokeWidth={3} />
                <Text style={tw`text-[#FFF9F0] font-bold text-lg text-center`}>{confirmText}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
