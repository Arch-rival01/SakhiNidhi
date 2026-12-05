import React, { useState, useEffect } from 'react';
import { showToast } from '../lib/toast';

export const LOCAL_APK_URL = '/downloads/sakhinidhi.apk';

export async function checkLocalApkAvailable(fetchImpl = fetch) {
  try {
    const res = await fetchImpl(LOCAL_APK_URL, { method: 'HEAD', cache: 'no-store' });
    if (!res || !res.ok) return false;
    const contentType = (res.headers?.get('content-type') || '').toLowerCase();
    // Reject Vite dev/preview SPA fallback returning index.html with 200 OK
    if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
      return false;
    }
    const len = res.headers?.get('content-length');
    if (len !== null && len !== undefined && Number(len) <= 0) return false;
    return true;
  } catch {
    return false;
  }
}

function tapVibrate(ms = 12) {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(ms);
  }
}

/* Compact inline SVG icons to avoid bundling lucide-react/framer-motion on '/' */
const IconDownload = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const IconSun = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

const IconMoon = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </svg>
);

const IconMenu = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <line x1="4" x2="20" y1="12" y2="12" />
    <line x1="4" x2="20" y1="6" y2="6" />
    <line x1="4" x2="20" y1="18" y2="18" />
  </svg>
);

const IconClose = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const IconWifiOff = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M12 20h.01" />
    <path d="M8.5 16.429a5 5 0 0 1 7 0" />
    <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
    <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
    <path d="M2 8.82a15 15 0 0 1 4.177-2.643" />
    <path d="M22 8.82a15 15 0 0 0-11.288-3.764" />
    <path d="m2 2 20 20" />
  </svg>
);

const IconVolume = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </svg>
);

const IconShieldCheck = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

const IconLandmark = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <line x1="3" x2="21" y1="22" y2="22" />
    <line x1="6" x2="6" y1="18" y2="11" />
    <line x1="10" x2="10" y1="18" y2="11" />
    <line x1="14" x2="14" y1="18" y2="11" />
    <line x1="18" x2="18" y1="18" y2="11" />
    <polygon points="12 2 20 7 4 7" />
  </svg>
);

const IconUsers = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const IconFileText = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    <path d="M10 9H8" />
    <path d="M16 13H8" />
    <path d="M16 17H8" />
  </svg>
);

const IconCreditCard = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect width="20" height="14" x="2" y="5" rx="2" />
    <line x1="2" x2="22" y1="10" y2="10" />
  </svg>
);

const IconLock = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const IconStar = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

const IconChevronDown = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const IconSend = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </svg>
);

export default function LandingPage({ onOpenBankSecret }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isCheckingApk, setIsCheckingApk] = useState(false);
  const [apkNoticeVisible, setApkNoticeVisible] = useState(false);
  const [apkNoticeScrollSeq, setApkNoticeScrollSeq] = useState(0);

  // Theme toggle with localStorage persistence
  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sakhinidhi_theme');
      if (saved) return saved === 'dark';
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sakhinidhi_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sakhinidhi_theme', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    if (!apkNoticeVisible || apkNoticeScrollSeq === 0) return;
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const noticeEl = document.getElementById('apk-missing-notice');
    if (!noticeEl || typeof noticeEl.scrollIntoView !== 'function') return;
    const rect = typeof noticeEl.getBoundingClientRect === 'function'
      ? noticeEl.getBoundingClientRect()
      : null;
    if (!rect || rect.top < 64 || rect.bottom > window.innerHeight) {
      noticeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [apkNoticeVisible, apkNoticeScrollSeq]);

  const toggleTheme = () => {
    tapVibrate(10);
    setIsDark(prev => !prev);
  };

  // Direct /downloads/sakhinidhi.apk Probe & Download Handler
  const handleDirectApkDownload = async () => {
    if (isCheckingApk) return;
    setIsCheckingApk(true);
    try {
      const available = await checkLocalApkAvailable();
      if (available) {
        setApkNoticeVisible(false);
        tapVibrate(20);
        import('../lib/voice')
          .then((m) => {
            m.playChime?.('cash');
            m.triggerHaptic?.('success');
          })
          .catch(() => {});
        showToast('Android APK डाउनलोड शुरू हो रहा है...', 'success');
        const link = document.createElement('a');
        link.href = LOCAL_APK_URL;
        link.download = 'SakhiNidhi.apk';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        setApkNoticeVisible(true);
        setApkNoticeScrollSeq((seq) => seq + 1);
        showToast('लोकल APK फ़ाइल अभी उपलब्ध नहीं है (/downloads/sakhinidhi.apk)', 'info');
      }
    } finally {
      setIsCheckingApk(false);
    }
  };

  const handleNewsletterSubmit = (e) => {
    e.preventDefault();
    if (!newsletterEmail || !newsletterEmail.includes('@')) {
      showToast('कृपया एक मान्य ईमेल दर्ज करें', 'error');
      return;
    }
    tapVibrate(15);
    setIsSubscribed(true);
    showToast('सखीनिधि समाचार पत्र के लिए धन्यवाद!', 'success');
    setNewsletterEmail('');
  };

  return (
    <div className="min-h-screen aquamorphic-bg text-slate-800 dark:text-slate-100 font-sans selection:bg-[#165A3E] selection:text-white relative overflow-x-clip transition-colors duration-200">
      {/* 1. STICKY NAVBAR */}
      <header className="sticky top-0 z-50 w-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-xs transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2">
          {/* Brand Logo & Title */}
          <a
            href="#"
            className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#165A3E] rounded-xl p-1"
          >
            <img
              src="/logo.png"
              alt="सखीनिधि लोगो"
              width="40"
              height="40"
              decoding="async"
              className="w-9 h-9 sm:w-11 sm:h-11 rounded-full object-contain shrink-0 bg-white p-0.5 shadow-sm border border-emerald-600/20 group-hover:scale-105 transition-transform"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-black text-lg sm:text-2xl text-[#165A3E] dark:text-emerald-400 leading-none tracking-tight truncate">
                  सखीनिधि
                </span>
                <span className="hidden sm:inline font-extrabold text-base sm:text-lg text-[#E8892B] dark:text-amber-400 leading-none truncate">
                  (SakhiNidhi)
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium tracking-wide truncate">
                ग्रामीण वित्तीय समावेशन • Idea Tribe 2026
              </p>
            </div>
          </a>

          {/* Desktop Navigation Links (>= 1024px) */}
          <nav className="hidden lg:flex items-center gap-6 xl:gap-8 font-semibold text-sm text-slate-600 dark:text-slate-300 shrink-0">
            <a href="#about" className="hover:text-[#165A3E] dark:hover:text-emerald-400 transition-colors rounded-md px-1 py-0.5 whitespace-nowrap">
              मिशन (About)
            </a>
            <a href="#features" className="hover:text-[#165A3E] dark:hover:text-emerald-400 transition-colors rounded-md px-1 py-0.5 whitespace-nowrap">
              सुविधाएं (Features)
            </a>
            <a href="#testimonials" className="hover:text-[#165A3E] dark:hover:text-emerald-400 transition-colors rounded-md px-1 py-0.5 whitespace-nowrap">
              अनुभव (Stories)
            </a>
            <a href="#faq" className="hover:text-[#165A3E] dark:hover:text-emerald-400 transition-colors rounded-md px-1 py-0.5 whitespace-nowrap">
              प्रश्नोत्तरी (FAQ)
            </a>
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center shrink-0 transition-colors"
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'लाइट थीम (Light Mode)' : 'डार्क थीम (Dark Mode)'}
            >
              {isDark ? <IconSun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" /> : <IconMoon className="w-4 h-4 sm:w-5 sm:h-5 text-slate-600" />}
            </button>

            <button
              type="button"
              onClick={handleDirectApkDownload}
              disabled={isCheckingApk}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-[#165A3E] to-[#1a6646] hover:from-[#0E3F2B] hover:to-[#165A3E] text-white shadow-sm hover:shadow-md transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <IconDownload className="w-4 h-4 shrink-0" />
              <span>डाउनलोड APK</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(prev => !prev)}
              className="lg:hidden w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
              aria-expanded={isMobileMenuOpen}
              aria-label="Toggle navigation menu"
            >
              {isMobileMenuOpen ? <IconClose className="w-5 h-5" /> : <IconMenu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 pt-3 pb-6 space-y-3 animate-fade-in">
            <div className="flex flex-col space-y-2 text-base font-semibold text-slate-700 dark:text-slate-200">
              <a href="#about" onClick={() => setIsMobileMenuOpen(false)} className="px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                मिशन व प्रभाव (Mission)
              </a>
              <a href="#features" onClick={() => setIsMobileMenuOpen(false)} className="px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                सुविधाएं (Features)
              </a>
              <a href="#testimonials" onClick={() => setIsMobileMenuOpen(false)} className="px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                सफलता की कहानियां (Stories)
              </a>
              <a href="#faq" onClick={() => setIsMobileMenuOpen(false)} className="px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                अक्सर पूछे जाने वाले सवाल (FAQ)
              </a>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  handleDirectApkDownload();
                }}
                className="w-full py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-[#165A3E] to-[#1a6646] text-white flex items-center justify-center gap-2 shadow-sm"
              >
                <IconDownload className="w-4 h-4" />
                <span>डाउनलोड एंड्रॉइड APK (Download APK)</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* 2. HERO SECTION */}
      <section className="relative pt-8 sm:pt-16 pb-14 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="max-w-4xl mx-auto">
          <div className="text-center space-y-5 sm:space-y-6 min-w-0">
            {/* Pill Badge */}
            <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/80 text-[#165A3E] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm font-bold shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#E8892B] shrink-0" />
              <span>🇮🇳 Idea Tribe 2026 • Rural Women Financial Inclusion</span>
            </div>

            {/* Bilingual Headline */}
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 dark:text-white tracking-tight leading-[1.15]">
                Offline-First Accounting for{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#165A3E] via-[#1a704a] to-[#E8892B] dark:from-emerald-400 dark:to-amber-400">
                  Rural Women SHGs
                </span>
              </h1>
              <p className="text-lg sm:text-2xl font-bold text-[#E8892B] dark:text-amber-400">
                ग्रामीण महिला सखी मंडलों का डिजिटल बहीखाता
              </p>
            </div>

            {/* Supporting Description */}
            <p className="text-sm sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              100% ऑफ़लाइन कार्यप्रणाली, 5 स्थानीय भाषाओं (संथाली ओल चिकी, हो, मुंडारी, हिंदी, अंग्रेजी) में आवाज सहायता, तथा नाबार्ड एवं बैंक क्रेडिट लिंकेज हेतु पारदर्शी स्वचालित बहीखाता प्रणाली। शून्य सर्वर लागत, शत-प्रतिशत वित्तीय स्वायत्तता।
            </p>

            {/* Primary APK download action */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 pt-2">
              <button
                type="button"
                onClick={handleDirectApkDownload}
                disabled={isCheckingApk}
                className="w-full sm:w-auto px-6 py-3.5 rounded-2xl text-base font-black bg-gradient-to-r from-[#E8892B] to-[#d97706] hover:from-[#d97706] hover:to-[#b45309] text-white shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2.5 transition-all transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <IconDownload className="w-5 h-5 shrink-0" />
                <span>Download Android APK</span>
              </button>
            </div>

            {/* In-Page Notice when /downloads/sakhinidhi.apk is not locally generated */}
            {apkNoticeVisible && (
              <div
                id="apk-missing-notice"
                role="alert"
                data-testid="apk-missing-notice"
                className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-300 dark:border-amber-700 text-left shadow-md space-y-2.5 animate-fade-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-extrabold text-sm text-amber-950 dark:text-amber-200">
                    लोकल APK फ़ाइल अभी उपलब्ध नहीं है (APK Binary Not Generated Yet)
                  </div>
                  <button
                    type="button"
                    onClick={() => setApkNoticeVisible(false)}
                    aria-label="Dismiss APK notice"
                    className="text-amber-800 dark:text-amber-300 hover:text-amber-950 font-bold text-xs px-1.5 py-0.5 rounded shrink-0"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  सीधे डाउनलोड पथ <code className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70 font-mono">/downloads/sakhinidhi.apk</code> पर अभी APK बिल्ड मौजूद नहीं है। Android Gradle या GitHub Actions से APK बनाएं और फिर पुनः प्रयास करें।
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setApkNoticeVisible(false)}
                    className="px-3 py-2 rounded-xl bg-amber-200/70 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200 text-xs font-bold"
                  >
                    बंद करें (Dismiss)
                  </button>
                </div>
              </div>
            )}

            {/* Trust Badges */}
            <div className="pt-3 flex flex-wrap items-center justify-center gap-3 sm:gap-6 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-1.5">
                <IconWifiOff className="w-4 h-4 text-[#165A3E] dark:text-emerald-400 shrink-0" />
                <span>100% Offline Dexie</span>
              </div>
              <div className="flex items-center gap-1.5">
                <IconVolume className="w-4 h-4 text-[#E8892B] dark:text-amber-400 shrink-0" />
                <span>5 Dialect Voice Assist</span>
              </div>
              <div className="flex items-center gap-1.5">
                <IconShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Triple Confirmation</span>
              </div>
              <div className="flex items-center gap-1.5">
                <IconLandmark className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>NABARD Ready</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. IMPACT & MISSION STATS SECTION */}
      <section id="about" className="py-12 sm:py-16 bg-white/75 dark:bg-slate-900/75 border-y border-slate-200/80 dark:border-slate-800 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              झारखंड के सखी मंडलों का अटूट विश्वास
            </h2>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base mt-2">
              Technology built specifically for grassroots rural self-reliance under JSLPS & DAY-NRLM
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            <div className="p-4 sm:p-6 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-center space-y-1 card-shadow">
              <div className="text-xl sm:text-4xl font-black text-[#165A3E] dark:text-emerald-400">3.2 Lakh+</div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">Tribal SHGs</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">झारखंड में सक्रिय स्वयं सहायता समूह</div>
            </div>

            <div className="p-4 sm:p-6 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-center space-y-1 card-shadow">
              <div className="text-xl sm:text-4xl font-black text-[#E8892B] dark:text-amber-400">35 Lakh+</div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">Women Members</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">साप्ताहिक बचत व आजीविका से जुड़ी महिलाएं</div>
            </div>

            <div className="p-4 sm:p-6 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-center space-y-1 card-shadow">
              <div className="text-xl sm:text-4xl font-black text-emerald-600 dark:text-emerald-400">₹0</div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">Zero Server Cost</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">100% ऑन-डिवाइस ऑफ़लाइन इंडेक्स्डडीबी</div>
            </div>

            <div className="p-4 sm:p-6 rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-center space-y-1 card-shadow">
              <div className="text-xl sm:text-4xl font-black text-blue-600 dark:text-blue-400">100 / 100</div>
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">NABARD Credit Score</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">6-पैरामीटर बैंक लिंकेज स्कोरिंग</div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. FEATURES SECTION (6 Responsive Capability Cards) */}
      <section id="features" className="py-14 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-[#165A3E] dark:text-emerald-300 text-xs font-bold mb-3">
            <span>✨ सशक्त तकनीक</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            ग्रामीण महिला सखी मंडलों के लिए 6 प्रमुख सुविधाएं
          </h2>
          <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base mt-3">
            Every feature is designed from first principles for zero-connectivity rural environments
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-8">
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-[#165A3E] dark:text-emerald-400 flex items-center justify-center mb-5">
              <IconUsers className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              साप्ताहिक समूह बचत (Group Savings)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              एक टैप में हाजिरी, चेहरे के अवतार चिप्स, और तुरंत बचत गणना। बैठक समाप्त होते ही बिना किसी कैलकुलेटर के सटीक साप्ताहिक वसूली रजिस्टर तैयार होता है।
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-[#E8892B] dark:text-amber-400 flex items-center justify-center mb-5">
              <IconFileText className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              पारदर्शी डिजिटल बहीखाता (Digital Ledger)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              डबल-एंट्री कैश-इन और कैश-आउट ट्रैकिंग। बैठक में एकत्रित एक-एक रुपये का सार्वजनिक हिसाब स्क्रीन पर दिखता है, जिससे दीदियों के बीच अटूट विश्वास बना रहता है।
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-5">
              <IconVolume className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              5 भाषाओं में आवाज सहायता (Voice Assist)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              संथाली (ओल चिकी), हो, मुंडारी, हिंदी, और अंग्रेजी में रीयल-टाइम ऑडियो मार्गदर्शन। जो दीदियां पढ़-लिख नहीं सकतीं, वे भी आवाज सुनकर स्वतंत्र रूप से हिसाब समझती हैं।
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-purple-950/80 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-5">
              <IconCreditCard className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              त्वरित सूक्ष्म ऋण व किश्तें (Micro-Loans & EMI)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              स्वचालित 2% मासिक ब्याज गणना, पारदर्शी किश्त अनुसूची, और अग्रिम भुगतान समायोजन। शून्य छिपा हुआ शुल्क, 100% स्पष्ट वित्तीय लेखांकन।
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-teal-100 dark:bg-teal-950/80 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-5">
              <IconLandmark className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              ऑफलाइन CKYC व बैंक लिंकेज (CKYC Portal)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              बिना इंटरनेट के आधार क्यूआर और पासबुक फोटो कैप्चर। नाबार्ड 6-पैरामीटर ग्रेडिंग से बैंक अधिकारी 48 घंटे में समूह को क्रेडिट लिंकेज स्वीकृत करते हैं।
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 card-shadow hover:card-elevated transition-all">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-5">
              <IconLock className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
              छेड़छाड़-मुक्त सुरक्षा (Tamper-Evident Audit)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">
              क्रिप्टोग्राफिक ऑडिट ट्रेल और अपरिवर्तनीय डिजिटल लेजर। किसी भी पुराने लेनदेन में बदलाव पकड़ा जाता है, जिससे भ्रष्टाचार की गुंजाइश शून्य हो जाती है।
            </p>
          </div>
        </div>
      </section>

      {/* 5. TESTIMONIALS SECTION */}
      <section id="testimonials" className="py-14 sm:py-24 bg-emerald-950 text-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-16">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-800/70 text-emerald-200 text-xs font-bold mb-3 border border-emerald-700">
              <IconStar className="w-3.5 h-3.5 text-amber-400" />
              <span>सच्ची सफलता की कहानियां</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
              ग्रामीण दीदियों की जुबानी, सखीनिधि की कहानी
            </h2>
            <p className="text-emerald-200 text-sm sm:text-base mt-2">
              Direct voices from Self-Help Group office-bearers across Jharkhand districts
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
            <div className="bg-emerald-900/60 border border-emerald-700/60 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl">
              <div>
                <div className="flex items-center gap-1 text-amber-400 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <IconStar key={i} className="w-4 h-4 text-amber-400" />
                  ))}
                </div>
                <p className="text-emerald-100 text-sm sm:text-base leading-relaxed italic mb-6">
                  "पहले कागजी बहीखाते में गलतियों के कारण समूह में बहस होती थी। सखीनिधि के ऑडियो बोलने और पारदर्शी रजिस्टर से अब हर दीदी का विश्वास पक्का हो गया है।"
                </p>
              </div>
              <div className="pt-4 border-t border-emerald-800">
                <div className="font-bold text-white text-base">मीना देवी (Meena Devi)</div>
                <div className="text-xs text-amber-300 font-medium">अध्यक्षा - फूलो-झानो महिला मंडल</div>
                <div className="text-xs text-emerald-300 mt-1">सुंदरनगर, पूर्वी सिंहभूम</div>
                <div className="mt-3 inline-block px-2.5 py-1 rounded-lg bg-emerald-800/80 text-[11px] font-bold text-emerald-200">
                  ₹1,24,000 वार्षिक बचत • 100% समय पर ऋण चुकता
                </div>
              </div>
            </div>

            <div className="bg-emerald-900/60 border border-emerald-700/60 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl">
              <div>
                <div className="flex items-center gap-1 text-amber-400 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <IconStar key={i} className="w-4 h-4 text-amber-400" />
                  ))}
                </div>
                <p className="text-emerald-100 text-sm sm:text-base leading-relaxed italic mb-6">
                  "बिना इंटरनेट के भी हमारे तोले में बैठक आसानी से हो जाती है। जब बैंक मैनेजर ने हमारा डिजिटल CKYC और क्रेडिट स्कोर देखा, तो 2 लाख का लोन 48 घंटे में मिल गया।"
                </p>
              </div>
              <div className="pt-4 border-t border-emerald-800">
                <div className="font-bold text-white text-base">सुनीता पटेल (Sunita Patel)</div>
                <div className="text-xs text-amber-300 font-medium">कोषाध्यक्ष - रोशनी स्वयं सहायता समूह</div>
                <div className="text-xs text-emerald-300 mt-1">खूंटी जिला, झारखंड</div>
                <div className="mt-3 inline-block px-2.5 py-1 rounded-lg bg-emerald-800/80 text-[11px] font-bold text-emerald-200">
                  ₹2,50,000 बैंक क्रेडिट लिंकेज स्वीकृत
                </div>
              </div>
            </div>

            <div className="bg-emerald-900/60 border border-emerald-700/60 rounded-3xl p-6 sm:p-8 flex flex-col justify-between shadow-xl">
              <div>
                <div className="flex items-center gap-1 text-amber-400 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <IconStar key={i} className="w-4 h-4 text-amber-400" />
                  ))}
                </div>
                <p className="text-emerald-100 text-sm sm:text-base leading-relaxed italic mb-6">
                  "संथाली (ओल चिकी) में आवाज सुनकर हमारी उन दीदियों को भी सब समझ आता है जो पढ़ना-लिखना नहीं जानतीं। अब हमें किसी बाहरी मुंशी की जरूरत नहीं है।"
                </p>
              </div>
              <div className="pt-4 border-t border-emerald-800">
                <div className="font-bold text-white text-base">लक्ष्मी बाई (Lakshmi Bai)</div>
                <div className="text-xs text-amber-300 font-medium">सचिव - उजाला आजीविका सखी मंडल</div>
                <div className="text-xs text-emerald-300 mt-1">दुमका, संताल परगना</div>
                <div className="mt-3 inline-block px-2.5 py-1 rounded-lg bg-emerald-800/80 text-[11px] font-bold text-emerald-200">
                  18 महिला उद्यमी • 100% डिजिटल हाजिरी
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ ACCORDION SECTION */}
      <section id="faq" className="py-14 sm:py-24 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto">
        <div className="text-center mb-10 sm:mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-[#165A3E] dark:text-emerald-300 text-xs font-bold mb-3">
            <span>प्रश्नोत्तरी</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            अक्सर पूछे जाने वाले सवाल (FAQ)
          </h2>
          <p className="text-slate-600 dark:text-slate-300 text-sm sm:text-base mt-2">
            Common questions answered for SHG leaders, bookkeepers, and bank officers
          </p>
        </div>

        <div className="space-y-4">
          {[
            {
              q: 'क्या सखीनिधि चलाने के लिए इंटरनेट की आवश्यकता है? (Does SakhiNidhi require internet?)',
              a: 'नहीं, सखीनिधि 100% ऑफ़लाइन काम करती है। साप्ताहिक बैठक, बचत जमा, हाजिरी, और ऋण वितरण जैसी सभी गतिविधियां बिना इंटरनेट के सीधे फोन के लोकल डेटाबेस (Dexie IndexedDB / SQLite) में दर्ज होती हैं। इंटरनेट मिलने पर ऐप ऑटो-बैकअप सुरक्षित कर लेता है।'
            },
            {
              q: 'आवाज (Audio Guidance) किन-किन भाषाओं में उपलब्ध है? (Supported languages?)',
              a: 'सखीनिधि 5 स्थानीय भाषाओं में पूर्ण ऑडियो सहायता प्रदान करती है: संथाली (ओल चिकी), हो, मुंडारी, हिंदी, और अंग्रेजी। स्क्रीन पर हर टैप पर स्पष्ट आवाज में राशि और नाम बोलकर सुनाया जाता है।'
            },
            {
              q: 'क्या हमारा वित्तीय डेटा पूरी तरह सुरक्षित है? (Is data safe?)',
              a: 'हाँ, पूरी तरह। आपका डेटा किसी भी असुरक्षित सर्वर पर नहीं जाता। सभी रिकॉर्ड्स एन्क्रिप्टेड रहते हैं और प्रत्येक प्रविष्टि का क्रिप्टोग्राफिक ऑडिट ट्रेल बनता है, जिससे कोई भी व्यक्ति पुराने आंकड़ों में छेड़छाड़ नहीं कर सकता।'
            },
            {
              q: 'बैंक क्रेडिट लिंकेज और NABARD स्कोर कैसे काम करता है? (Credit scoring?)',
              a: 'ऐप नियमित बैठकों, 100% उपस्थिति, समय पर बचत और ऋण चुकाने के आधार पर 6-पैरामीटर नाबार्ड क्रेडिट स्कोर (0 से 100) तैयार करता है। बैंक शाखा प्रबंधक इस डिजिटल स्कोर को देखकर तुरंत सीसीएल (Cash Credit Limit) स्वीकृत करते हैं।'
            },
            {
              q: 'क्या हम पासबुक और रिपोर्ट प्रिंट या शेयर कर सकते हैं? (Passbook exports?)',
              a: 'हाँ, मात्र एक क्लिक में सम्पूर्ण पासबुक, त्रैमासिक ऑडिट शीट, और ऋण विवरण का पीडीएफ तैयार किया जा सकता है। प्रत्येक रिपोर्ट पर एक सत्यापन क्यूआर कोड होता है जिसे बैंक या पंचायत में प्रस्तुत किया जा सकता है।'
            }
          ].map((faq, index) => {
            const isOpen = openFaqIndex === index;
            return (
              <div
                key={index}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 overflow-hidden shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                  className="w-full px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 text-left font-bold text-slate-900 dark:text-white text-sm sm:text-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#165A3E]"
                  aria-expanded={isOpen}
                >
                  <span className="min-w-0">{faq.q}</span>
                  <IconChevronDown
                    className={`w-5 h-5 text-slate-500 transition-transform duration-200 shrink-0 ${
                      isOpen ? 'rotate-180 text-[#165A3E] dark:text-emerald-400' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-6 pb-5 text-slate-600 dark:text-slate-300 text-sm sm:text-base leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-3 animate-fade-in">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. DIRECT APK DOWNLOAD BANNER */}
      <section id="download-app" className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="bg-gradient-to-r from-[#165A3E] via-[#124831] to-[#0E3F2B] rounded-3xl p-6 sm:p-12 lg:p-16 text-white text-center shadow-xl relative overflow-hidden">
          <div className="relative z-10 max-w-3xl mx-auto space-y-6">
            <span className="inline-block px-3.5 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30">
              100% Free & Open Source
            </span>
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight leading-tight">
              अपने सखी मंडल को आज ही डिजिटल और आत्मनिर्भर बनाएं
            </h2>
            <p className="text-emerald-100 text-sm sm:text-lg max-w-2xl mx-auto leading-relaxed">
              Join thousands of rural women across Jharkhand who manage their SHG finances with transparency, pride, and zero internet dependency.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 pt-2">
              <button
                type="button"
                onClick={handleDirectApkDownload}
                disabled={isCheckingApk}
                className="w-full sm:w-auto px-7 py-4 rounded-2xl text-base font-black bg-[#E8892B] hover:bg-[#d97706] text-white shadow-lg flex items-center justify-center gap-2.5 transition-all"
              >
                <IconDownload className="w-5 h-5 shrink-0" />
                <span>डाउनलोड एंड्रॉइड APK</span>
              </button>
            </div>

            <div className="pt-2 text-xs text-emerald-200/80 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-semibold">
              <span>✓ 100% नि:शुल्क</span>
              <span>✓ शून्य मासिक शुल्क</span>
              <span>✓ शून्य सर्वर लागत</span>
              <span>✓ 100% ऑफ़लाइन कार्यक्षम</span>
            </div>
          </div>
        </div>
      </section>

      {/* 8. MULTI-COLUMN COMPREHENSIVE FOOTER */}
      <footer className="bg-slate-900 text-slate-400 text-sm border-t border-slate-800 pt-14 pb-10 transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 sm:gap-10 pb-10 border-b border-slate-800">
            {/* Col 1 & 2: Brand & Mission */}
            <div className="lg:col-span-2 space-y-4 min-w-0">
              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt="सखीनिधि लोगो"
                  width="40"
                  height="40"
                  loading="lazy"
                  decoding="async"
                  className="w-10 h-10 rounded-full object-contain bg-white p-0.5 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <span className="font-black text-xl text-white">सखीनिधि (SakhiNidhi)</span>
                  <div className="text-[11px] text-amber-400 font-semibold">Idea Tribe 2026 Winner</div>
                </div>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed max-w-sm">
                ग्रामीण महिला स्वयं सहायता समूहों (SHGs) के लिए 100% ऑफ़लाइन, आवाज-निर्देशित वित्तीय बहीखाता और CKYC डिजिटल प्लेटफॉर्म।
              </p>
              <div className="text-xs text-slate-500">
                Built with ❤️ for rural women empowerment in Jharkhand, India.
              </div>
            </div>

            {/* Col 3: Product Links */}
            <div className="space-y-3">
              <h4 className="font-bold text-white text-base">उत्पाद (Product)</h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <button type="button" onClick={handleDirectApkDownload} className="hover:text-emerald-400 transition-colors text-left">
                    एंड्रॉइड APK डाउनलोड
                  </button>
                </li>
                <li>
                  <a href="#features" className="hover:text-emerald-400 transition-colors">
                    आवाज सहायता (Voice Assist)
                  </a>
                </li>
                <li>
                  <button type="button" onClick={onOpenBankSecret} className="hover:text-amber-400 transition-colors text-left flex items-center gap-1">
                    <IconLandmark className="w-3.5 h-3.5 shrink-0" />
                    <span>बैंक अधिकारी पोर्टल</span>
                  </button>
                </li>
              </ul>
            </div>

            {/* Col 4: Community & Resources */}
            <div className="space-y-3">
              <h4 className="font-bold text-white text-base">संसाधन (Resources)</h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <a href="#about" className="hover:text-emerald-400 transition-colors">
                    मिशन व प्रभाव (Mission)
                  </a>
                </li>
                <li>
                  <a href="#testimonials" className="hover:text-emerald-400 transition-colors">
                    सफलता की कहानियां
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-emerald-400 transition-colors">
                    प्रश्नोत्तरी (FAQ)
                  </a>
                </li>
                <li>
                  <span className="text-slate-500">जनजातीय भाषाएं (Ol Chiki, Ho)</span>
                </li>
              </ul>
            </div>

            {/* Col 5: Newsletter & Contact */}
            <div className="space-y-3">
              <h4 className="font-bold text-white text-base">अपडेट पाएं (Newsletter)</h4>
              <p className="text-xs text-slate-400">
                सखीनिधि के नए फीचर्स और अपडेट्स सीधे अपनी ईमेल पर प्राप्त करें।
              </p>
              {isSubscribed ? (
                <div className="p-3 bg-emerald-950/80 border border-emerald-700/60 rounded-xl text-emerald-300 text-xs font-bold">
                  ✓ धन्यवाद! आप सखीनिधि अपडेट्स से जुड़ चुके हैं।
                </div>
              ) : (
                <form onSubmit={handleNewsletterSubmit} className="space-y-2">
                  <div className="flex rounded-xl overflow-hidden border border-slate-700 bg-slate-800/80 focus-within:border-emerald-500">
                    <input
                      type="email"
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder="आपका ईमेल पता"
                      className="w-full min-w-0 bg-transparent px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 bg-[#165A3E] hover:bg-emerald-700 text-white flex items-center justify-center transition-colors shrink-0"
                      title="सबमिट करें"
                      aria-label="Submit email"
                    >
                      <IconSend className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Bottom Bar: Copyright & Social */}
          <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <div className="text-center sm:text-left">
              © 2026 सखीनिधि (SakhiNidhi) • Idea Tribe 2026. सर्वाधिकार सुरक्षित (MIT License).
            </div>

            <div className="flex flex-wrap items-center justify-center gap-5 sm:gap-6">
              <button
                type="button"
                onClick={onOpenBankSecret}
                className="text-slate-400 hover:text-white transition-colors flex items-center gap-1"
              >
                <IconLandmark className="w-3.5 h-3.5" />
                <span>Bank Portal</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="text-slate-400 hover:text-white transition-colors flex items-center gap-1"
              >
                {isDark ? <IconSun className="w-3.5 h-3.5 text-amber-400" /> : <IconMoon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
