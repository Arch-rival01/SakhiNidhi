import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, Modal, Animated, Platform } from 'react-native';
import { Check, XCircle, Volume2 } from 'lucide-react-native';
import { speak, triggerHaptic, playChime } from '../lib/voice';
import tw from '../lib/tw';

/**
 * TripleConfirmationModal:
 * 1. Animated green tick (or red cross)
 * 2. Instant cash chime + Spoken read-back ("Sita Hansda, savings 100 rupees")
 * 3. Haptic vibration feedback
 */
export default function TripleConfirmationModal({
  isOpen,
  type = 'success', // 'success' | 'error'
  title = '',
  spokenMessage = '',
  details = '',
  amount = null,
  onClose,
  duration = 2600
}) {
  const tickScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        if (onClose) onClose();
      }, duration);

      return () => clearTimeout(timer);
    }
  }, [isOpen, duration, onClose]);

  // Tick / cross "pop" (web: spring damping 10, stiffness 200)
  useEffect(() => {
    if (!isOpen) return undefined;
    tickScale.setValue(0);
    const anim = Animated.spring(tickScale, {
      toValue: 1,
      damping: 10,
      stiffness: 200,
      mass: 1,
      useNativeDriver: Platform.OS !== 'web'
    });
    anim.start();
    return () => anim.stop();
  }, [isOpen, tickScale]);

  if (!isOpen) return null;

  const isSuccess = type === 'success';

  const handleReplay = () => {
    playChime(isSuccess ? 'cash' : 'error');
    triggerHaptic('tap');
    if (spokenMessage) {
      speak(spokenMessage);
    }
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={!!isOpen}
      onRequestClose={() => { if (onClose) onClose(); }}
      statusBarTranslucent
    >
      <View style={tw`flex-1 items-center justify-center p-4 bg-black/60`}>
        <View
          style={tw.style(
            'w-full max-w-sm rounded-3xl p-6 shadow-2xl items-center bg-white border-4',
            isSuccess ? 'border-emerald-500' : 'border-red-500'
          )}
        >
          {/* Animated Circle Icon */}
          <Animated.View
            style={[
              tw.style(
                'w-24 h-24 rounded-full items-center justify-center mb-4 shadow-lg',
                isSuccess ? 'bg-emerald-500' : 'bg-red-500'
              ),
              { transform: [{ scale: tickScale }] }
            ]}
          >
            {isSuccess ? (
              <Check size={56} strokeWidth={3.5} color="#FFFFFF" />
            ) : (
              <XCircle size={56} strokeWidth={2.5} color="#FFFFFF" />
            )}
          </Animated.View>

          <Text
            style={tw.style('font-black text-2xl mb-1 text-center', isSuccess ? 'text-emerald-900' : 'text-red-900')}
          >
            {title}
          </Text>

          {amount !== null ? (
            <Text style={tw`text-3xl font-black text-slate-800 mb-2 text-center`}>
              {`₹${amount}`}
            </Text>
          ) : null}

          {details ? (
            <Text style={tw`text-base font-semibold text-slate-600 mb-4 text-center`}>
              {details}
            </Text>
          ) : null}

          <Pressable
            onPress={handleReplay}
            accessibilityRole="button"
            style={({ pressed }) => [
              tw.style(
                'flex-row items-center gap-1.5 px-3.5 py-1.5 rounded-full shadow-sm',
                pressed ? 'bg-emerald-200' : 'bg-emerald-100/90'
              ),
              pressed && { transform: [{ scale: 0.95 }] }
            ]}
          >
            <Volume2 size={16} color="#047857" />
            <Text style={tw`text-xs font-bold text-emerald-800`}>पुष्टि दोबारा सुनें (Tap to Replay Sound)</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
