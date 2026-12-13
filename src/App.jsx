import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LoadingFallback, TabLoadingFallback } from './components/LoadingFallback';
import { showToast } from './lib/toast';

// Lazy-loaded route and page components for optimal code splitting
const LOCAL_DEMO_BUILD = import.meta.env.DEV || import.meta.env.VITE_LOCAL_DEMO_MODE === 'true';
const LandingPage = lazy(() => import('./pages/LandingPage'));
const DownloadPage = lazy(() => import('./pages/Download'));
const BankDashboard = lazy(() => import('./pages/BankDashboard'));
const AppShell = lazy(() => import('./layouts/AppShell'));
const Home = lazy(() => import('./pages/Home'));
const Meeting = lazy(() => import('./pages/Meeting'));
const Loans = lazy(() => import('./pages/Loans'));
const CKYC = lazy(() => import('./pages/CKYC'));
const Reports = lazy(() => import('./pages/Reports'));
const JoinGroup = lazy(() => import('./pages/JoinGroup'));
const Toast = lazy(() => import('./components/Toast'));

export function getInitialRoute() {
  if (typeof window === 'undefined') return 'landing';
  const isStandalone = (
    Capacitor.isNativePlatform() ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    (document.referrer && document.referrer.includes('android-app://'))
  );

  const path = window.location.pathname;
  const search = window.location.search;

  if (path.startsWith('/bank')) return 'bank';
  if (path === '/download') return 'download';
  if (path === '/app' || search.includes('mode=apk') || isStandalone) return 'app';
  return 'landing';
}

export default function App() {
  const { t } = useTranslation();
  const [currentRoute, setCurrentRoute] = useState(getInitialRoute);
  const [appTab, setAppTab] = useState('home');
  const [meetingInitialStep, setMeetingInitialStep] = useState(1);
  const [tabHistory, setTabHistory] = useState(['home']);
  const [group, setGroup] = useState(null);
  const [localDemoMode, setIsLocalDemoMode] = useState(false);
  const [dbInitialized, setDbInitialized] = useState(false);

  const navigateTo = useCallback((route) => {
    setCurrentRoute(route);
    if (route === 'bank') {
      window.history.pushState({}, '', `/bank/${group?.id || 1}`);
    } else if (route === 'download') {
      window.history.pushState({}, '', '/download');
    } else if (route === 'app') {
      window.history.pushState({}, '', '/app');
    } else {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [group?.id]);

  const switchTab = useCallback((newTab, stepOrDir = null) => {
    if (newTab === 'bank') {
      navigateTo('bank');
      return;
    }

    const nextStep = newTab === 'meeting' && typeof stepOrDir === 'number' && stepOrDir > 1
      ? stepOrDir
      : 1;
    setMeetingInitialStep(nextStep);

    if (newTab === appTab) return;

    const dir = typeof stepOrDir === 'number' && stepOrDir < 0
      ? -1
      : (newTab === 'home' && stepOrDir === null ? -1 : 1);
    setTabHistory(prev => dir > 0 ? [...prev, newTab] : (prev.length > 1 ? prev.slice(0, -1) : ['home']));
    setAppTab(newTab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [appTab, navigateTo]);

  const goBackTab = useCallback(() => {
    if (tabHistory.length > 1) {
      const nextHistory = [...tabHistory];
      nextHistory.pop();
      const target = nextHistory[nextHistory.length - 1] || 'home';
      setTabHistory(nextHistory);
      setAppTab(target);
      return true;
    }
    if (appTab !== 'home') {
      setTabHistory(['home']);
      setAppTab('home');
      return true;
    }
    return false;
  }, [tabHistory, appTab]);

  // Detect route changes on browser popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(getInitialRoute());
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Lock body scroll only when AppShell (app route with an active group) is rendered
  useEffect(() => {
    window.scrollTo(0, 0);
    const shouldLockShell = currentRoute === 'app' && Boolean(group);
    if (shouldLockShell) {
      document.documentElement.style.overflow = 'hidden';
      document.documentElement.style.height = '100dvh';
      document.body.style.overflow = 'hidden';
      document.body.style.height = '100dvh';
    } else {
      document.documentElement.style.overflow = '';
      document.documentElement.style.height = '';
      document.body.style.overflow = '';
      document.body.style.height = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.documentElement.style.height = '';
      document.body.style.overflow = '';
      document.body.style.height = '';
    };
  }, [currentRoute, group]);

  // Hardware Back Button Handler (Capacitor Android back button & gesture)
  useEffect(() => {
    let lastBackTime = 0;

    const backButtonHandler = CapApp.addListener('backButton', ({ canGoBack }) => {
      // 1. If currently in bank or download page, go back to previous screen
      if (currentRoute === 'bank' || currentRoute === 'download') {
        const isStandalone = Capacitor.isNativePlatform() || window.matchMedia('(display-mode: standalone)').matches;
        navigateTo(isStandalone ? 'app' : 'landing');
        return;
      }

      // 2. If in the main App (APK mode)
      if (currentRoute === 'app') {
        // Smoothly animate back through tab history
        const handled = goBackTab();
        if (handled) return;

        // If on 'home' tab and history is empty, require double-press to exit (standard Android pattern)
        const now = Date.now();
        if (now - lastBackTime < 2500) {
          CapApp.exitApp();
        } else {
          lastBackTime = now;
          showToast('बाहर निकलने के लिए दोबारा दबाएं (Press back again to exit)', 'info');
        }
        return;
      }

      // 3. Landing page mode
      if (canGoBack) {
        window.history.back();
      } else {
        const now = Date.now();
        if (now - lastBackTime < 2500) {
          CapApp.exitApp();
        } else {
          lastBackTime = now;
          showToast('बाहर निकलने के लिए दोबारा दबाएं', 'info');
        }
      }
    });

    return () => {
      backButtonHandler.then(listener => listener.remove()).catch(() => {});
    };
  }, [currentRoute, appTab, tabHistory, navigateTo, goBackTab]);

  // Initialize DB only when entering app/bank routes; never block landing or download on cloud sync
  useEffect(() => {
    if ((currentRoute !== 'app' && currentRoute !== 'bank') || group) {
      return;
    }

    let cancelled = false;

    async function initDb() {
      try {
        const { db } = await import('./lib/db');
        if (!cancelled) {
          if (currentRoute === 'bank') {
            const localGroups = await db.groups.toArray();
            if (cancelled) return;
            setGroup(localGroups[0] || null);
          } else {
            const sync = await import('./lib/sync');
            if (LOCAL_DEMO_BUILD) {
              const selectedGroupId = window.localStorage.getItem('sakhinidhi_selected_group_id');
              await sync.clearGroupAuthorization().catch((error) => {
                console.error('Unable to clear the previous cloud session for local demo mode.', error);
              });
              if (cancelled) return;
              sync.setLocalDemoMode(true);
              setIsLocalDemoMode(true);

              let localGroups = await db.groups.toArray();
              if (cancelled) return;
              if (localGroups.length === 0) {
                const { loadDemoData } = await import('./lib/demoData');
                await loadDemoData();
                if (cancelled) return;
                localGroups = await db.groups.toArray();
              }
              const demoGroup = localGroups.find((localGroup) => String(localGroup.id) === selectedGroupId) || localGroups[0];
              if (!demoGroup) throw new Error('Local demo group could not be initialized.');
              window.localStorage.setItem('sakhinidhi_selected_group_id', String(demoGroup.id));
              setGroup(demoGroup);
            } else {
              sync.setLocalDemoMode(false);
              setIsLocalDemoMode(false);
              const authorizedGroup = await sync.restoreAuthorizedGroup();
              if (cancelled) return;
              setGroup(authorizedGroup);
            }
          }
          setDbInitialized(true);
        }
      } catch (err) {
        console.error('DB Init error:', err);
        if (!cancelled) {
          setDbInitialized(true);
        }
      }
    }

    initDb();
    return () => {
      cancelled = true;
    };
  }, [currentRoute, group]);

  useEffect(() => {
    if (currentRoute !== 'app' || !group || localDemoMode) return undefined;
    let cancelled = false;
    let unsubscribe = () => {};
    let stopAutoSync = () => {};
    import('./lib/sync')
      .then((sync) => {
        if (cancelled) return;
        unsubscribe = sync.subscribeSyncStatus((state) => {
          if (state.status === 'unauthorized') setGroup(null);
        });
        sync.startAutoSync();
        stopAutoSync = sync.stopAutoSync;
      })
      .catch((error) => {
        console.error('Unable to start cloud sync.', error);
      });
    return () => {
      cancelled = true;
      unsubscribe();
      stopAutoSync();
    };
  }, [currentRoute, group, localDemoMode]);

  const handleResetGroup = async () => {
    try {
      const { clearGroupAuthorization } = await import('./lib/sync');
      await clearGroupAuthorization();
    } catch (error) {
      console.error('Unable to clear SHG authorization.', error);
    }
    setIsLocalDemoMode(false);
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

  const renderRouteContent = () => {
    if (!dbInitialized && (currentRoute === 'app' || currentRoute === 'bank') && !group) {
      return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#F8F9FA] p-6 text-center">
          <img
            src="/logo.png"
            alt="सखीनिधि लोगो"
            width="64"
            height="64"
            className="w-16 h-16 rounded-full object-contain shadow-lg animate-pulse mb-3 bg-white p-1"
          />
          <h2 className="font-bold text-lg text-[#165A3E]">सखीनिधि (SakhiNidhi)</h2>
        </div>
      );
    }

    // 1. HIDDEN BANK OFFICER DASHBOARD (Direct link /bank/:groupId only)
    if (currentRoute === 'bank') {
      return (
        <Suspense fallback={<LoadingFallback message="बैंक पोर्टल लोड हो रहा है..." />}>
          <BankDashboard
            groupId={group?.id || 1}
            onBack={() => navigateTo('landing')}
          />
        </Suspense>
      );
    }

    // 2. DOWNLOAD PAGE (Standalone webpage for downloading APK)
    if (currentRoute === 'download') {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
          <header className="bg-white border-b border-slate-200 py-3 px-4">
            <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => navigateTo('landing')}
                className="font-bold text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 whitespace-nowrap"
              >
                ← Back to Project Website
              </button>
              <span className="font-bold text-xs text-[#165A3E] whitespace-nowrap">SakhiNidhi APK</span>
            </div>
          </header>

          <main className="flex-1 px-4 py-8">
            <Suspense fallback={<LoadingFallback />}>
              <DownloadPage />
            </Suspense>
          </main>

          <footer className="py-4 text-center text-xs text-slate-400 border-t border-slate-200">
            SakhiNidhi • Idea Tribe 2026 Hackathon
          </footer>
        </div>
      );
    }

    // 3. ANDROID APK APP UI (Loaded when user opens APK or visits /app)
    if (currentRoute === 'app') {
      if (!group) {
        return (
          <Suspense fallback={<LoadingFallback />}>
            <JoinGroup onComplete={(selectedGroup) => setGroup(selectedGroup)} />
          </Suspense>
        );
      }

      return (
        <Suspense fallback={<LoadingFallback />}>
          <AppShell
            currentTab={appTab}
            onTabChange={(tab) => switchTab(tab)}
            group={group}
            localDemoMode={localDemoMode}
            onResetGroup={handleResetGroup}
            screenNarration={getTabNarration()}
            onBack={goBackTab}
            canGoBack={tabHistory.length > 1 || appTab !== 'home'}
          >
            <div key={appTab} className="w-full transform-gpu animate-fade-in">
              <Suspense fallback={<TabLoadingFallback />}>
                {appTab === 'home' && <Home group={group} onNavigate={(tab, opts) => switchTab(tab, opts?.step || 1)} />}
                {appTab === 'meeting' && (
                  <Meeting
                    key={`meeting-${meetingInitialStep}`}
                    group={group}
                    initialStep={meetingInitialStep}
                    onFinish={() => switchTab('home', -1)}
                  />
                )}
                {appTab === 'loans' && <Loans group={group} />}
                {appTab === 'ckyc' && <CKYC group={group} onNavigate={(tab, opts) => switchTab(tab, opts?.step || 1)} />}
                {appTab === 'reports' && (
                  <Reports
                    group={group}
                    onNavigate={(tab, opts) => switchTab(tab, opts?.step || 1)}
                    onResetGroup={handleResetGroup}
                  />
                )}
              </Suspense>
            </div>
          </AppShell>
        </Suspense>
      );
    }

    // 4. PUBLIC WEBSITE (LANDING PAGE WITH ABOUT & DOWNLOAD SECTION - DEFAULT)
    return (
      <Suspense fallback={<LoadingFallback />}>
        <LandingPage
          onOpenBankSecret={() => navigateTo('bank')}
        />
      </Suspense>
    );
  };

  return (
    <>
      {renderRouteContent()}
      <Suspense fallback={null}>
        <Toast />
      </Suspense>
    </>
  );
}
