import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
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

export default function DownloadPage({ onPreviewApp }) {
  const { t } = useTranslation();
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [apkAvailable, setApkAvailable] = useState(null);
  const [isCheckingApk, setIsCheckingApk] = useState(false);
  const [showMissingNotice, setShowMissingNotice] = useState(false);

  useEffect(() => {
    let active = true;
    const currentUrl = typeof window !== 'undefined' ? window.location.href : 'https://sakhi-nidhi.vercel.app/download';
    QRCode.toDataURL(currentUrl, { width: 180, margin: 1 })
      .then((url) => {
        if (active) setQrCodeUrl(url);
      })
      .catch((err) => console.error(err));

    checkLocalApkAvailable().then((available) => {
      if (!active) return;
      setApkAvailable(available);
      if (!available) {
        setShowMissingNotice(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleDownloadApk = async (e) => {
    e?.preventDefault?.();
    if (isCheckingApk) return;
    setIsCheckingApk(true);
    try {
      const available = await checkLocalApkAvailable();
      setApkAvailable(available);
      if (available) {
        setShowMissingNotice(false);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(20);
        }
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
        setShowMissingNotice(true);
        showToast('लोकल APK फ़ाइल अभी उपलब्ध नहीं है (/downloads/sakhinidhi.apk)', 'info');
      }
    } finally {
      setIsCheckingApk(false);
    }
  };

  const handleSpeakSteps = () => {
    const installStepsText = `सखीनिधि ऐप इंस्टॉल करने के 4 आसान चरण: पहला, डाउनलोड एपीके बटन दबाएं। दूसरा, डाउनलोड की गई फाइल खोलें। तीसरा, फोन सेटिंग में अननोन ऐप्स को अनुमति दें। चौथा, इंस्टॉल पर टैप करें। यह ऐप बिना इंटरनेट के भी सुरक्षित चलेगा।`;
    import('../lib/voice')
      .then((m) => m.speak?.(installStepsText))
      .catch(() => {});
  };

  const steps = [
    {
      num: 1,
      color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      textKey: 'download.step1',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <path d="M12 18v-6" />
          <path d="m9 15 3 3 3-3" />
        </svg>
      )
    },
    {
      num: 2,
      color: 'bg-blue-50 text-blue-800 border-blue-200',
      textKey: 'download.step2',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
          <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
        </svg>
      )
    },
    {
      num: 3,
      color: 'bg-amber-50 text-amber-800 border-amber-200',
      textKey: 'download.step3',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </svg>
      )
    },
    {
      num: 4,
      color: 'bg-purple-50 text-purple-800 border-purple-200',
      textKey: 'download.step4',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      )
    }
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      {/* Aquamorphic Hero Banner */}
      <div className="bg-gradient-to-br from-[#165A3E] via-[#1a6646] to-[#0E3D2A] text-white rounded-[32px] p-5 sm:p-9 shadow-[0_16px_40px_-10px_rgba(22,90,62,0.25)] text-center flex flex-col items-center relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-center gap-2 mb-4 max-w-full">
          <span className="flex items-center gap-1.5 bg-black/25 text-emerald-200 text-[10px] font-bold px-3 py-1 rounded-full uppercase border border-white/10">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true">
              <path d="M12 20h.01" />
              <path d="M8.5 16.429a5 5 0 0 1 7 0" />
              <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
              <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
              <path d="M2 8.82a15 15 0 0 1 4.177-2.643" />
              <path d="M22 8.82a15 15 0 0 0-11.288-3.764" />
              <path d="m2 2 20 20" />
            </svg>
            <span>100% Offline Native</span>
          </span>
          <span className="flex items-center gap-1.5 bg-[#E8892B] text-white text-[10px] font-black px-3 py-1 rounded-full uppercase shadow-xs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
              <path d="m16 16 2 2 4-4" />
              <path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14" />
              <path d="m7.5 4.27 9 5.15" />
              <polyline points="3.29 7 12 12 20.71 7" />
              <line x1="12" y1="22" x2="12" y2="12" />
            </svg>
            <span>Android APK Build</span>
          </span>
        </div>

        <img
          src="/logo.png"
          alt="SakhiNidhi Logo"
          width="64"
          height="64"
          decoding="async"
          className="w-16 h-16 rounded-full object-contain mb-3 bg-white p-1 shadow-md"
        />

        <h2 className="font-black text-2xl sm:text-3xl tracking-tight mb-2 text-white">
          {t('download.heading')}
        </h2>
        <p className="text-xs sm:text-sm text-emerald-100 font-medium max-w-md mb-6 leading-relaxed">
          {t('download.subheading')}
        </p>

        {/* Action Buttons */}
        <div className="w-full max-w-sm space-y-3">
          <button
            type="button"
            onClick={handleDownloadApk}
            disabled={isCheckingApk}
            className="w-full min-h-[52px] px-6 py-3.5 rounded-2xl bg-[#E8892B] hover:bg-[#d97706] disabled:opacity-75 text-white font-black text-base flex items-center justify-center gap-2.5 shadow-[0_8px_20px_rgba(232,137,43,0.35)] transition-transform active:scale-[0.98] cursor-pointer"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 shrink-0" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>{isCheckingApk ? 'जाँच हो रही है...' : t('download.download_button')}</span>
          </button>

          <div className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-white/10 text-white font-bold text-xs flex items-center justify-center gap-2 border border-white/20">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true">
              <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
              <path d="M12 18h.01" />
            </svg>
            <span className="truncate">Direct Local Binary: /downloads/sakhinidhi.apk</span>
          </div>
        </div>

        {/* Missing Local APK Notice */}
        {showMissingNotice && apkAvailable === false && (
          <div
            role="alert"
            data-testid="apk-missing-notice"
            className="w-full max-w-md mt-4 p-4 rounded-2xl bg-amber-50 text-slate-900 border-2 border-amber-300 text-left shadow-lg space-y-2.5 animate-fade-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-extrabold text-xs sm:text-sm text-amber-900">
                लोकल APK फ़ाइल अभी उपलब्ध नहीं है (APK Binary Not Generated Yet)
              </div>
              <button
                type="button"
                onClick={() => setShowMissingNotice(false)}
                aria-label="Dismiss notice"
                className="text-amber-800 hover:text-amber-950 font-bold text-xs px-1.5 py-0.5 rounded"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              इस सर्वर पर <code className="px-1 py-0.5 rounded bg-amber-100 text-amber-950 font-mono">/downloads/sakhinidhi.apk</code> अभी जनरेट नहीं किया गया है। आप तुरंत ब्राउज़र डेमो में पूरा ऑफ़लाइन ऐप चला सकती हैं।
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {onPreviewApp && (
                <button
                  type="button"
                  onClick={onPreviewApp}
                  className="px-3.5 py-2 rounded-xl bg-[#165A3E] hover:bg-[#0E3F2B] text-white text-xs font-bold transition-colors"
                >
                  Try Demo in Browser
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadApk}
                className="px-3 py-2 rounded-xl bg-amber-200/70 hover:bg-amber-200 text-amber-950 text-xs font-bold transition-colors"
              >
                पुनः जाँचें (Recheck)
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 pt-3.5 border-t border-emerald-600/40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-emerald-200 font-medium">
          <span>Android 8.0+</span>
          <span>•</span>
          <span>Full Native Build</span>
          <span>•</span>
          <span>Rs. 0 Free License</span>
        </div>
      </div>

      {/* 4 Step Installation Guide with Aquamorphic Glass */}
      <div className="aquamorphic-glass-glow rounded-[30px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
          <div className="min-w-0">
            <h3 className="font-extrabold text-base text-slate-900">
              इंस्टॉल करने के 4 आसान चरण (Install Steps)
            </h3>
            <p className="text-[11px] text-slate-500">
              फोन में एक बार इंस्टॉल करें और हमेशा बिना इंटरनेट चलाएं
            </p>
          </div>
          <button
            type="button"
            onClick={handleSpeakSteps}
            className="h-8 px-3 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#165A3E] font-bold text-xs flex items-center gap-1.5 border border-emerald-200 shadow-2xs shrink-0 transition-transform active:scale-95"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
            <span>सुनें</span>
          </button>
        </div>

        <div className="space-y-3">
          {steps.map(s => (
            <div
              key={s.num}
              className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/70 border border-slate-200/70 shadow-2xs transition-transform hover:-translate-y-0.5"
            >
              <div className={`w-8 h-8 rounded-xl ${s.color} border flex items-center justify-center font-black text-sm shrink-0 mt-0.5`}>
                {s.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-xs text-slate-900">
                  चरण {s.num}
                </div>
                <div className="text-xs text-slate-600 font-medium mt-0.5">
                  {t(s.textKey)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* QR Code Card for Other Phones */}
      {qrCodeUrl && (
        <div className="aquamorphic-glass rounded-[30px] p-6 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left shadow-xs">
          <div className="bg-white p-3 rounded-2xl border border-amber-200 shadow-sm shrink-0">
            <img src={qrCodeUrl} alt="Download QR" width="112" height="112" className="w-28 h-28" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-900 bg-amber-100 px-2.5 py-0.5 rounded-full uppercase">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 text-amber-700" aria-hidden="true">
                <rect width="5" height="5" x="3" y="3" rx="1" />
                <rect width="5" height="5" x="16" y="3" rx="1" />
                <rect width="5" height="5" x="3" y="16" rx="1" />
                <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
                <path d="M21 21v.01" />
                <path d="M12 7v3a2 2 0 0 1-2 2H7" />
                <path d="M3 12h.01" />
                <path d="M12 3h.01" />
                <path d="M12 16v.01" />
                <path d="M16 12h1" />
                <path d="M21 12v.01" />
                <path d="M12 21v-1" />
              </svg>
              <span>सखी मंडल शेयर</span>
            </div>
            <h4 className="font-extrabold text-sm text-slate-900">
              अन्य दीदी के फोन से QR कोड स्कैन करें
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              यह QR कोड किसी भी मोबाइल कैमरे से स्कैन करने पर सीधे ऐप डाउनलोड पेज खुल जाता है।
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
