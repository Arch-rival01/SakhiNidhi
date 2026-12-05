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
  const [languageReady, setLanguageReady] = React.useState(false);

  useEffect(() => {
    let active = true;
    initAppLanguage()
      .catch((error) => {
        console.error('Unable to restore the saved app language.', error);
      })
      .finally(() => {
        if (active) setLanguageReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (fontError) console.error('Unable to load the Santali Ol Chiki font.', fontError);
  }, [fontError]);

  if ((!fontsLoaded && !fontError) || !languageReady) return null;

  return (
    <GlobalErrorBoundary>
      <SafeAreaProvider>
        <StatusBar style="dark" backgroundColor="#FFFFFF" />
        <RootNavigator />
      </SafeAreaProvider>
    </GlobalErrorBoundary>
  );
}
