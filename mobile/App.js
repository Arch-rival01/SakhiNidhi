import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import GlobalErrorBoundary, { setupGlobalErrorHandler } from './src/components/GlobalErrorBoundary';
import { initAppLanguage, OL_CHIKI_FONT_MAP } from './src/i18n';

// Initialize global uncaught JS exception handler to prevent unhandled crash terminations
setupGlobalErrorHandler();

export default function App() {
  const [fontsLoaded, fontError] = useFonts(OL_CHIKI_FONT_MAP || {});

  useEffect(() => {
    // Restore the user's previously selected language (SQLite / secure store)
    initAppLanguage().catch(() => {});
  }, []);

  useEffect(() => {
    if (fontError) console.error('Unable to load the Santali Ol Chiki font.', fontError);
  }, [fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GlobalErrorBoundary>
      <SafeAreaProvider>
        <StatusBar style="dark" backgroundColor="#FFFFFF" />
        <RootNavigator />
      </SafeAreaProvider>
    </GlobalErrorBoundary>
  );
}
