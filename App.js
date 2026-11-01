import './src/i18n/i18n';
import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useDeviceContext } from 'twrnc';
import tw from './src/lib/tw';
import App from './src/App';

export default function Root() {
  // Re-evaluates twrnc breakpoints (sm:/md:/lg:) when the window size changes
  useDeviceContext(tw);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <App />
    </SafeAreaProvider>
  );
}
