import React, { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react-native';
import tw from '../lib/tw';

let toastFn = null;

export function showToast(message, type = 'success') {
  if (toastFn) toastFn({ message, type, id: Date.now() });
}

export default function Toast({ bottomOffset = 96 }) {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    toastFn = (t) => {
      // Keep only the latest single toast so notifications never stack or flood the screen
      setToasts([t]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== t.id));
      }, 2400);
    };
    return () => { toastFn = null; };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <View pointerEvents="box-none" style={[tw`absolute left-0 right-0 items-center px-4 z-50`, { bottom: bottomOffset }]}>
      {toasts.map((t) => {
        const Icon = t.type === 'error' ? AlertCircle : t.type === 'info' ? Info : CheckCircle2;
        return (
          <View
            key={t.id}
            style={tw.style(
              'w-full max-w-sm p-4 rounded-2xl shadow-xl flex-row items-center justify-between gap-3 border-2',
              t.type === 'error'
                ? 'bg-[#D94E34] border-red-700'
                : t.type === 'info'
                ? 'bg-blue-600 border-blue-700'
                : 'bg-[#1B6B4A] border-emerald-800'
            )}
          >
            <View style={tw`flex-row items-center gap-2.5 flex-1`}>
              <Icon size={24} color="#FFFFFF" />
              <Text style={tw`text-white font-bold text-base flex-1`}>{t.message}</Text>
            </View>
            <Pressable
              hitSlop={8}
              onPress={() => setToasts((prev) => prev.filter((i) => i.id !== t.id))}
            >
              <X size={20} color="rgba(255,255,255,0.8)" />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
