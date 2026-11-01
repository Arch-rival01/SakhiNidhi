import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Platform, Linking } from 'react-native';
import { Download, Smartphone, QrCode, WifiOff, FileDown, FolderOpen, ShieldAlert, CheckCircle2, Volume2, PackageCheck, ExternalLink } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';
import { triggerHaptic, speak, playChime } from '../lib/voice';
import { showToast } from '../components/Toast';
import { WEB_APP_URL } from '../lib/config';
import tw from '../lib/tw';

// Primary download from Vercel static asset (public/downloads/sakhinidhi.apk)
const APK_PATH = '/downloads/sakhinidhi.apk';
const GITHUB_APK_URL = 'https://github.com/Arch-rival01/SakhiNidhi/releases/download/latest/SakhiNidhi.apk';

// Same as the web <a href="/downloads/sakhinidhi.apk" download="SakhiNidhi.apk">
function openApkDownload() {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = APK_PATH;
    link.download = 'SakhiNidhi.apk';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }
  Linking.openURL(`${WEB_APP_URL}${APK_PATH}`).catch((err) => console.error(err));
}

function openExternal(url) {
  Linking.openURL(url).catch((err) => console.error(err));
}

export default function DownloadPage() {
  const { t } = useTranslation();
  const [qrCodeUrl] = useState(() =>
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : `${WEB_APP_URL}/download`
  );
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  // eslint-disable-next-line no-unused-vars
  const handleDownloadApk = () => {
    playChime('cash');
    triggerHaptic('success');
    showToast('Android APK डाउनलोड शुरू हो रहा है...', 'success');
    openApkDownload();
  };

  const handleInstallPwa = async () => {
    playChime('tap');
    triggerHaptic('tap');
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        showToast('ऐप सफलतापूर्वक इंस्टॉल हो गया!', 'success');
      }
      setDeferredPrompt(null);
    } else {
      showToast('ब्राउज़र मेनू से "Add to Home Screen" चुनें या APK डाउनलोड करें।', 'info');
    }
  };

  const installStepsText = `सखीनिधि ऐप इंस्टॉल करने के 4 आसान चरण: पहला, डाउनलोड एपीके बटन दबाएं। दूसरा, डाउनलोड की गई फाइल खोलें। तीसरा, फोन सेटिंग में अननोन ऐप्स को अनुमति दें। चौथा, इंस्टॉल पर टैप करें। यह ऐप बिना इंटरनेट के भी सुरक्षित चलेगा।`;

  const steps = [
    {
      num: 1,
      icon: FileDown,
      color: 'bg-emerald-50',
      iconColor: '#065F46', // emerald-800
      textKey: 'download.step1'
    },
    {
      num: 2,
      icon: FolderOpen,
      color: 'bg-blue-50',
      iconColor: '#1E40AF', // blue-800
      textKey: 'download.step2'
    },
    {
      num: 3,
      icon: ShieldAlert,
      color: 'bg-amber-50',
      iconColor: '#92400E', // amber-800
      textKey: 'download.step3'
    },
    {
      num: 4,
      icon: CheckCircle2,
      color: 'bg-purple-50',
      iconColor: '#6B21A8', // purple-800
      textKey: 'download.step4'
    }
  ];

  return (
    // Rendered by App inside its own ScrollView (px-4 py-8, like the web <main>), so no ScrollView here
    <View style={tw`w-full max-w-2xl self-center gap-6`}>
      {/* Hero Banner */}
      <View style={tw`bg-[#165A3E] rounded-3xl p-6 sm:p-8 shadow-md items-center`}>
        <View style={tw`flex-row flex-wrap items-center justify-center gap-2 mb-3`}>
          <View style={tw`flex-row items-center gap-1 bg-emerald-900 px-2.5 py-1 rounded-full border border-emerald-700/50`}>
            <WifiOff size={12} color="#FCD34D" />
            <Text style={tw`text-emerald-200 text-[10px] font-bold uppercase`}>100% Offline PWA</Text>
          </View>
          <View style={tw`flex-row items-center gap-1 bg-[#E8892B] px-2.5 py-1 rounded-full`}>
            <PackageCheck size={12} color="#FFFFFF" />
            <Text style={tw`text-white text-[10px] font-black uppercase`}>Android APK</Text>
          </View>
        </View>

        <Text style={tw`font-black text-2xl sm:text-3xl tracking-tight mb-2 text-white text-center`}>
          {t('download.heading')}
        </Text>
        <Text style={tw`text-xs sm:text-sm text-emerald-100 font-medium max-w-md mb-6 leading-relaxed text-center`}>
          {t('download.subheading')}
        </Text>

        {/* Action Buttons */}
        <View style={tw`w-full max-w-sm gap-2.5`}>
          <Pressable
            accessibilityRole="link"
            onPress={openApkDownload}
            style={({ pressed, hovered }) =>
              tw.style(
                'w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#E8892B] flex-row items-center justify-center gap-2.5 shadow-md',
                (pressed || hovered) && 'bg-[#d97706]'
              )
            }
          >
            <Download size={20} color="#FFFFFF" strokeWidth={2.5} />
            <Text style={tw`text-white font-black text-base`}>{t('download.download_button')}</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={handleInstallPwa}
            style={({ pressed, hovered }) =>
              tw.style(
                'w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-white/10 flex-row items-center justify-center gap-2 border border-white/20',
                (pressed || hovered) && 'bg-white/20'
              )
            }
          >
            <Smartphone size={16} color="#FCD34D" />
            <Text style={tw`text-white font-bold text-xs`}>{t('download.install_pwa_button')}</Text>
          </Pressable>

          {/* GitHub Direct Link Fallback */}
          <View style={tw`pt-1 items-center`}>
            <Pressable
              accessibilityRole="link"
              onPress={() => openExternal(GITHUB_APK_URL)}
              style={tw`flex-row items-center gap-1`}
            >
              <Text style={[tw`text-[11px] text-emerald-200 underline`, { textDecorationColor: '#34D399' }]}>
                वैकल्पिक: GitHub Direct Release से डाउनलोड करें
              </Text>
              <ExternalLink size={12} color="#A7F3D0" />
            </Pressable>
          </View>
        </View>

        <View style={tw`mt-4 pt-3 border-t border-emerald-600/40 flex-row flex-wrap items-center justify-center gap-3`}>
          <Text style={tw`text-[11px] text-emerald-200 font-medium`}>Android 8.0+</Text>
          <Text style={tw`text-[11px] text-emerald-200 font-medium`}>•</Text>
          <Text style={tw`text-[11px] text-emerald-200 font-medium`}>Full Native Build</Text>
          <Text style={tw`text-[11px] text-emerald-200 font-medium`}>•</Text>
          <Text style={tw`text-[11px] text-emerald-200 font-medium`}>Rs. 0 Free</Text>
        </View>
      </View>

      {/* 4 Step Installation Guide */}
      <View style={tw`bg-white rounded-2xl p-5 border border-slate-200 shadow-sm gap-3.5`}>
        <View style={tw`flex-row items-center justify-between gap-2 pb-2 border-b border-slate-100`}>
          <View style={tw`flex-1`}>
            <Text style={tw`font-bold text-base text-slate-900`}>
              इंस्टॉल करने के 4 आसान चरण (Install Steps)
            </Text>
            <Text style={tw`text-[11px] text-slate-500`}>
              फोन में एक बार इंस्टॉल करें और हमेशा बिना इंटरनेट चलाएं
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => speak(installStepsText)}
            style={({ pressed, hovered }) =>
              tw.style(
                'h-8 px-2.5 rounded-full bg-emerald-50 flex-row items-center gap-1 border border-emerald-200',
                (pressed || hovered) && 'bg-emerald-100'
              )
            }
          >
            <Volume2 size={14} color="#165A3E" />
            <Text style={tw`text-[#165A3E] font-bold text-xs`}>सुनें</Text>
          </Pressable>
        </View>

        <View style={tw`gap-2.5`}>
          {steps.map(s => {
            const Icon = s.icon;
            return (
              <View key={s.num} style={tw`flex-row items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100`}>
                <View style={tw.style('w-8 h-8 rounded-lg items-center justify-center shrink-0 mt-0.5', s.color)}>
                  <Icon size={16} color={s.iconColor} strokeWidth={2.2} />
                </View>
                <View style={tw`flex-1`}>
                  <Text style={tw`font-bold text-xs text-slate-800`}>
                    चरण {s.num}
                  </Text>
                  <Text style={tw`text-xs text-slate-600 font-medium mt-0.5`}>
                    {t(s.textKey)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* QR Code Card for Other Phones */}
      {qrCodeUrl ? (
        <View style={tw`bg-amber-50/80 rounded-2xl p-5 border border-amber-200 shadow-sm flex-col sm:flex-row items-center gap-4`}>
          <View style={tw`bg-white p-2.5 rounded-xl border border-amber-200 shadow-sm shrink-0`}>
            <QRCode value={qrCodeUrl} size={112} color="#000000" backgroundColor="#FFFFFF" quietZone={2} />
          </View>
          <View style={tw`gap-1 items-center sm:items-start sm:flex-1`}>
            <View style={tw`flex-row items-center gap-1 bg-amber-200/80 px-2 py-0.5 rounded-md`}>
              <QrCode size={12} color="#78350F" />
              <Text style={tw`text-[10px] font-bold text-amber-900 uppercase`}>सखी मंडल शेयर</Text>
            </View>
            <Text style={tw`font-bold text-sm text-slate-900 text-center sm:text-left`}>
              अन्य दीदी के फोन से QR कोड स्कैन करें
            </Text>
            <Text style={tw`text-xs text-slate-600 leading-relaxed text-center sm:text-left`}>
              यह QR कोड किसी भी मोबाइल कैमरे से स्कैन करने पर सीधे ऐप डाउनलोड पेज खुल जाता है।
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
