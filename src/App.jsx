import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, Pressable, ScrollView, BackHandler, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import LandingPage from './pages/LandingPage';
import DownloadPage from './pages/Download';
import BankDashboard from './pages/BankDashboard';
import AppShell from './layouts/AppShell';
import Home from './pages/Home';
import Meeting from './pages/Meeting';
import Loans from './pages/Loans';
import CKYC from './pages/CKYC';
import Reports from './pages/Reports';
import Onboarding from './pages/Onboarding';
import Toast, { showToast } from './components/Toast';
import { db } from './lib/db';
import { syncNow } from './lib/sync';
import { localStore } from './lib/storage';
import tw from './lib/tw';

const isWeb = Platform.OS === 'web';

// Web keeps the public website routes; the installed app always opens the SHG app
function routeFromLocation() {
  if (!isWeb) return 'app';
  const path = window.location.pathname;
  const search = window.location.search;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (path.startsWith('/bank')) return 'bank';
  if (path === '/download') return 'download';
  if (path === '/app' || search.includes('mode=apk') || isStandalone) return 'app';
  return 'landing';
}

function bankIdFromLocation() {
  if (!isWeb) return null;
  const match = window.location.pathname.match(/^\/bank\/(\d+)/);
  return match ? Number(match[1]) : null;
}

export default function App() {
  const { t } = useTranslation();
  const [currentRoute, setCurrentRoute] = useState(routeFromLocation); // 'landing' | 'download' | 'bank' | 'app'
  const [appTab, setAppTab] = useState('home');
  const [group, setGroup] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);
  const lastBackTime = useRef(0);

  // Browser back/forward between website routes
  useEffect(() => {
    if (!isWeb) return undefined;
    const handlePopState = () => setCurrentRoute(routeFromLocation());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = useCallback((route) => {
    setCurrentRoute(route);
    if (isWeb) {
      const paths = { bank: `/bank/${group?.id || 1}`, download: '/download', app: '/app', landing: '/' };
      window.history.pushState({}, '', paths[route] || '/');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [group]);

  // Android hardware back button & gesture
  useEffect(() => {
    const onBack = () => {
      if (currentRoute === 'bank' || currentRoute === 'download') {
        navigateTo(isWeb ? 'landing' : 'app');
        return true;
      }

      if (currentRoute === 'app') {
        // If not on 'home' tab, navigate back to 'home' instead of closing
        if (appTab !== 'home') {
          setAppTab('home');
          return true;
        }

        // On 'home', require double-press to exit (standard Android pattern)
        const now = Date.now();
        if (now - lastBackTime.current < 2500) {
          BackHandler.exitApp();
        } else {
          lastBackTime.current = now;
          showToast('बाहर निकलने के लिए दोबारा दबाएं (Press back again to exit)', 'info');
        }
        return true;
      }

      return false;
    };

    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [currentRoute, appTab, navigateTo]);

  // Initialize DB - offline-first with immediate cloud sync & selected group recovery
  useEffect(() => {
    async function initDb() {
      try {
        // Sync with Supabase so groups formed on any phone are available, but never hold the
        // app on the splash screen for more than 3s on a slow network (sync keeps running)
        let timedOut = false;
        const initialSync = syncNow().catch(() => {});
        await Promise.race([
          initialSync,
          new Promise(resolve => setTimeout(() => { timedOut = true; resolve(); }, 3000))
        ]);
        if (timedOut) {
          // Reload the visible screen once the late sync has pulled cloud records
          initialSync.then(() => setDataVersion(v => v + 1));
        }

        const groups = await db.groups.toArray();
        if (groups.length > 0) {
          const savedId = localStore.getItem('sakhinidhi_selected_group_id');
          const match = groups.find(g => String(g.id) === String(savedId));
          setGroup(match || groups[0]);
        } else {
          setGroup(null);
        }
      } catch (err) {
        console.error('DB Init error:', err);
      } finally {
        setIsLoading(false);
      }
    }
    initDb();
  }, []);

  if (isLoading) {
    return (
      <View style={tw`flex-1 items-center justify-center bg-[#F8F9FA] p-6`}>
        <View style={tw`w-12 h-12 rounded-2xl bg-[#165A3E] items-center justify-center shadow-md mb-3`}>
          <Text style={tw`text-white font-black text-2xl`}>₹</Text>
        </View>
        <Text style={tw`font-bold text-lg text-[#165A3E] mb-3`}>सखीनिधि (SakhiNidhi)</Text>
        <ActivityIndicator color="#165A3E" />
      </View>
    );
  }

  // 1. BANK OFFICER DASHBOARD (web: /bank/:groupId, app: Reports -> bank view)
  if (currentRoute === 'bank' || (currentRoute === 'app' && appTab === 'bank')) {
    return (
      <View style={tw`flex-1`}>
        <BankDashboard
          groupId={bankIdFromLocation() || group?.id || 1}
          onBack={() => {
            if (currentRoute === 'app') setAppTab('reports');
            else navigateTo(isWeb ? 'landing' : 'app');
          }}
        />
        <Toast />
      </View>
    );
  }

  // 2. DOWNLOAD PAGE (website only)
  if (currentRoute === 'download') {
    return (
      <SafeAreaView style={tw`flex-1 bg-slate-50`}>
        <View style={tw`bg-white border-b border-slate-200 py-3 px-4`}>
          <View style={tw`w-full max-w-4xl self-center flex-row items-center justify-between`}>
            <Pressable onPress={() => navigateTo('landing')}>
              <Text style={tw`font-bold text-xs text-slate-500`}>← Back to Project Website</Text>
            </Pressable>
            <Text style={tw`font-bold text-xs text-[#165A3E]`}>SakhiNidhi APK</Text>
          </View>
        </View>

        <ScrollView style={tw`flex-1`} contentContainerStyle={tw`px-4 py-8`}>
          <DownloadPage />
          <View style={tw`py-4 mt-8 border-t border-slate-200`}>
            <Text style={tw`text-center text-xs text-slate-400`}>SakhiNidhi • Tribe 2026 Hackathon</Text>
          </View>
        </ScrollView>
        <Toast />
      </SafeAreaView>
    );
  }

  // 3. SHG APP UI (installed app, or /app on the web)
  if (currentRoute === 'app') {
    if (!group) {
      return (
        <View style={tw`flex-1`}>
          <Onboarding
            key={dataVersion}
            onComplete={async (selectedGrp) => {
              if (selectedGrp) {
                setGroup(selectedGrp);
                return;
              }
              const groups = await db.groups.toArray();
              if (groups.length > 0) {
                setGroup(groups[0]);
              }
            }}
          />
          <Toast />
        </View>
      );
    }

    const handleResetGroup = () => {
      localStore.removeItem('sakhinidhi_selected_group_id');
      setAppTab('home');
      setGroup(null);
    };

    const getTabNarration = () => {
      const localized = t(`narration.${appTab}`, '');
      if (localized) return localized;
      if (appTab === 'meeting') return 'साप्ताहिक बैठक स्क्रीन। उपस्थिति मार्क करें और सदस्यों की बचत दर्ज करें।';
      if (appTab === 'loans') return 'ऋण और किस्त स्क्रीन। सदस्यों के चालू ऋण और मासिक किस्तें देखें।';
      if (appTab === 'ckyc') return 'सचिव CKYC केंद्र। सदस्यों का केंद्रीय केवाईसी, आधार, पैन व बैंक खाता दस्तावेज़ सत्यापन करें।';
      if (appTab === 'reports') return 'रिपोर्ट और पासबुक स्क्रीन। सदस्य पासबुक, रोकड़ बही और उपस्थिति रजिस्टर डाउनलोड करें।';
      return `सखीनिधि। ${group?.name || 'सखी मंडल'} का डिजिटल खाता। बैठक शुरू करने के लिए बैठक बटन दबाएं।`;
    };

    return (
      <AppShell
        currentTab={appTab}
        onTabChange={setAppTab}
        group={group}
        onResetGroup={handleResetGroup}
        screenNarration={getTabNarration()}
      >
        {appTab === 'home' && <Home key={dataVersion} group={group} onNavigate={setAppTab} />}
        {appTab === 'meeting' && <Meeting key={dataVersion} group={group} onFinish={() => setAppTab('home')} />}
        {appTab === 'loans' && <Loans key={dataVersion} group={group} />}
        {appTab === 'ckyc' && <CKYC key={dataVersion} group={group} onNavigate={setAppTab} />}
        {appTab === 'reports' && (
          <Reports
            key={dataVersion}
            group={group}
            onNavigate={setAppTab}
            onResetGroup={handleResetGroup}
          />
        )}
      </AppShell>
    );
  }

  // 4. PUBLIC WEBSITE (landing page with about & download section - default on web)
  return (
    <View style={tw`flex-1`}>
      <LandingPage
        onDownload={() => navigateTo('download')}
        onOpenBankSecret={() => navigateTo('bank')}
        onPreviewApp={() => navigateTo('app')}
      />
      <Toast />
    </View>
  );
}
