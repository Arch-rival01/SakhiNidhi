import React, { useRef } from 'react';
import { View, Text, Pressable, ScrollView, Platform, Linking, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Download,
  WifiOff,
  Volume2,
  Users,
  CheckCircle2,
  Smartphone,
  Globe,
  Landmark,
  Play,
  ExternalLink,
  ChevronRight
} from 'lucide-react-native';
import { showToast } from '../components/Toast';
import { playChime, triggerHaptic } from '../lib/voice';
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

// CSS grid replacement: split items into rows of `cols` equal-width (flex-1) cells
function chunk(items, cols) {
  const rows = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return rows;
}

const MEMBERS = [
  { initials: 'SH', avatar: 'bg-[#165A3E]', name: 'सीता', amount: '₹100', paid: true },
  { initials: 'PM', avatar: 'bg-amber-600', name: 'पार्वती', amount: '₹100', paid: true },
  { initials: 'MK', avatar: 'bg-purple-600', name: 'मालोती', amount: '₹100', paid: true },
  { initials: 'SS', avatar: 'bg-slate-400', name: 'सुमित्रा', amount: 'बाकी', paid: false }
];

const STATS = [
  {
    value: '3.2 Lakh+',
    valueColor: 'text-[#165A3E]',
    title: 'Tribal SHGs in Jharkhand',
    desc: 'Operating under JSLPS across 24 districts, with weekly savings in remote village tolas.'
  },
  {
    value: '35 Lakh+',
    valueColor: 'text-[#E8892B]',
    title: 'Rural Women Members',
    desc: 'Empowering women through collective micro-savings, internal lending, and micro-enterprises.'
  },
  {
    value: '0 Server Cost',
    valueColor: 'text-blue-700',
    title: 'Client-Side Architecture',
    desc: 'Full offline Dexie IndexedDB storage with zero mandatory server dependencies or monthly API bills.'
  },
  {
    value: '100 / 100',
    valueColor: 'text-purple-700',
    title: 'Audited Credit Score',
    desc: '6-parameter scoring enables commercial banks to evaluate SHGs without cumbersome paper audits.'
  }
];

const FEATURES = [
  {
    icon: Users,
    iconBg: 'bg-emerald-50',
    iconColor: '#165A3E',
    title: 'Avatar-First UI',
    desc: 'No complex dropdowns or small form fields. Every member has a clear face avatar with color-coded initials. Attendance is marked with a single tap.',
    footer: 'Single-tap roll call',
    footerColor: '#065F46' // emerald-800
  },
  {
    icon: Volume2,
    iconBg: 'bg-amber-50',
    iconColor: '#E8892B',
    title: 'Voice & Instant Chime',
    desc: (
      <>
        Every calculation and balance speaks aloud. Spoken Hindi number phrases like{' '}
        <Text style={tw`italic`}>"do sau"</Text> or <Text style={tw`italic`}>"paanch sau"</Text>{' '}
        automatically transcribe into ₹200 and ₹500.
      </>
    ),
    footer: 'Zero-lag audio feedback',
    footerColor: '#E8892B'
  },
  {
    icon: CheckCircle2,
    iconBg: 'bg-blue-50',
    iconColor: '#2563EB', // blue-600
    title: 'Triple Confirmation',
    desc: 'Financial trust is critical. Every savings entry and loan repayment triggers triple confirmation: an animated green tick mark, audio read-back, and device vibration.',
    footer: 'Sight • Sound • Haptic',
    footerColor: '#1D4ED8' // blue-700
  },
  {
    icon: Globe,
    iconBg: 'bg-purple-50',
    iconColor: '#7E22CE', // purple-700
    title: 'Ol Chiki & Indigenous Languages',
    desc: 'Full multilingual support for Santhali (Ol Chiki ᱥᱟᱱᱛᱟᱲᱤ), Ho (ᱦᱳ), Mundari (ᱢᱩᱱᱰᱟᱨᱤ), Hindi, and English with Google Noto Sans typography.',
    footer: '5 language engines',
    footerColor: '#6B21A8' // purple-800
  }
];

const INSTALL_STEPS = [
  { num: 1, title: 'Download APK', desc: 'Click download button above.' },
  { num: 2, title: 'Open File', desc: 'Tap on the notification or Downloads folder.' },
  { num: 3, title: 'Allow Unknown Apps', desc: 'Toggle permission in Android Settings.' },
  { num: 4, title: 'Install & Run Offline', desc: 'Tap Install. Works 100% without internet!' }
];

export default function LandingPage({ onDownload, onOpenBankSecret, onPreviewApp }) {
  const { width } = useWindowDimensions();
  // Tailwind breakpoints: sm 640, lg 1024 (grid-cols-1 sm:grid-cols-2 lg:grid-cols-4)
  const isLg = width >= 1024;
  const gridCols = width >= 1024 ? 4 : width >= 640 ? 2 : 1;

  const scrollRef = useRef(null);
  const sectionY = useRef({});

  // eslint-disable-next-line no-unused-vars
  const handleDirectApkDownload = () => {
    playChime('cash');
    triggerHaptic('success');
    showToast('Android APK डाउनलोड हो रहा है...', 'success');
    openApkDownload();
  };

  const scrollToSection = (key) => {
    const y = sectionY.current[key];
    if (y == null) return;
    scrollRef.current?.scrollTo({ y, animated: true });
  };

  const scrollToAbout = () => scrollToSection('about');
  const scrollToFeatures = () => scrollToSection('features');
  const scrollToInstall = () => scrollToSection('install');

  const saveSectionY = (key) => (e) => {
    sectionY.current[key] = e.nativeEvent.layout.y;
  };

  return (
    <SafeAreaView style={tw`flex-1 bg-[#FDFCFB]`} edges={['top', 'bottom']}>
      {/* 1. TOP NAVBAR (kept outside the ScrollView so it stays pinned like the web sticky nav) */}
      <View style={tw`z-50 bg-white/90 border-b border-slate-200/80 shadow-sm`}>
        <View style={tw`w-full max-w-6xl self-center px-4 sm:px-6 h-16 flex-row items-center justify-between gap-2`}>
          {/* Logo & Brand */}
          <View style={tw`flex-row items-center gap-2.5 shrink`}>
            <LinearGradient
              colors={['#165A3E', '#0E3D2A']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={tw`w-9 h-9 rounded-xl items-center justify-center shadow-sm`}
            >
              <Text style={tw`text-white font-black text-xl`}>₹</Text>
            </LinearGradient>
            <View style={tw`shrink`}>
              <Text style={tw`font-black text-lg tracking-tight text-slate-900 leading-tight`}>
                सखीनिधि <Text style={tw`text-[#165A3E] font-extrabold text-sm sm:text-base`}>(SakhiNidhi)</Text>
              </Text>
              <Text style={tw`text-[10px] text-emerald-800 font-bold`}>
                Idea Tribe 2026 • Women-led Enterprises
              </Text>
            </View>
          </View>

          {/* Nav Links */}
          <View style={tw`flex-row items-center gap-3 sm:gap-5`}>
            <View style={tw`hidden md:flex flex-row items-center gap-6`}>
              {[
                { label: 'About Project', onPress: scrollToAbout },
                { label: 'Key Features', onPress: scrollToFeatures },
                { label: 'Install Guide', onPress: scrollToInstall }
              ].map((link) => (
                <Pressable key={link.label} accessibilityRole="button" onPress={link.onPress}>
                  {({ pressed, hovered }) => (
                    <Text style={tw.style('text-xs font-bold', pressed || hovered ? 'text-[#165A3E]' : 'text-slate-600')}>
                      {link.label}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={onPreviewApp}
              style={({ pressed, hovered }) =>
                tw.style(
                  'hidden sm:flex flex-row h-9 px-3.5 rounded-xl bg-emerald-50 items-center gap-1.5 border border-emerald-200/80',
                  (pressed || hovered) && 'bg-emerald-100'
                )
              }
            >
              <Smartphone size={14} color="#165A3E" />
              <Text style={tw`text-[#165A3E] font-bold text-xs`}>Launch Web App</Text>
            </Pressable>

            <Pressable
              accessibilityRole="link"
              onPress={openApkDownload}
              style={({ pressed, hovered }) =>
                tw.style(
                  'h-9 sm:h-10 px-4 sm:px-5 rounded-xl bg-[#165A3E] flex-row items-center gap-1.5 shadow-sm',
                  (pressed || hovered) && 'bg-[#124933]'
                )
              }
            >
              <Download size={16} color="#FFFFFF" strokeWidth={2.4} />
              <Text style={tw`text-white font-black text-xs sm:text-sm`}>Download APK</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView ref={scrollRef} style={tw`flex-1`} keyboardShouldPersistTaps="handled">
        {/* 2. HERO SECTION WITH MODERN PHONE MOCKUP */}
        <View style={tw`relative pt-12 pb-16 sm:pt-20 sm:pb-24 px-4 sm:px-6 overflow-hidden`}>
          {/* Decorative soft glow background */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(209,250,229,0.4)', 'rgba(255,251,235,0.3)', 'rgba(255,251,235,0)']}
            locations={[0, 0.5, 1]}
            style={tw`absolute top-0 left-0 right-0 h-[500px]`}
          />

          <View style={tw.style('w-full max-w-6xl self-center gap-10 lg:gap-8 items-center', isLg ? 'flex-row' : 'flex-col')}>
            {/* Left Hero Content (lg:col-span-7) */}
            <View style={[tw`gap-5 items-center lg:items-start`, isLg ? { flex: 7 } : tw`w-full`]}>
              <LinearGradient
                colors={['#ECFDF5', '#FFFBEB']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={tw`flex-row items-center gap-2 border border-emerald-200/80 px-4 py-1.5 rounded-full shadow-sm`}
              >
                <View style={tw`h-2 w-2 rounded-full bg-emerald-600`} />
                <Text style={tw`shrink text-[#165A3E] text-xs font-bold text-center lg:text-left`}>
                  Idea Tribe 2026 Hackathon • Women-led Enterprises
                </Text>
              </LinearGradient>

              <Text style={tw`text-3xl sm:text-5xl lg:text-6xl font-black text-slate-900 leading-[1.15] tracking-tight text-center lg:text-left`}>
                Digital Financial Swaraj for{' '}
                <Text style={tw`text-[#165A3E]`}>Tribal Women SHGs</Text>
              </Text>

              <Text style={tw`text-sm sm:text-lg text-slate-600 font-medium leading-relaxed max-w-xl text-center lg:text-left`}>
                An offline-first, audio-guided micro-accounting app built for Self-Help Groups in Jharkhand. Distributed as a free, lightweight native Android APK running 100% without internet.
              </Text>

              {/* CTAs */}
              <View style={tw`w-full flex-row flex-wrap items-center justify-center lg:justify-start gap-3.5 pt-2`}>
                <Pressable
                  accessibilityRole="link"
                  onPress={openApkDownload}
                  style={({ pressed, hovered }) =>
                    tw.style(
                      'min-h-[50px] px-6 py-3.5 rounded-2xl bg-[#E8892B] flex-row items-center justify-center gap-2.5 shadow-md',
                      (pressed || hovered) && 'bg-[#d97706]'
                    )
                  }
                >
                  <Download size={20} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={tw`text-white font-black text-sm sm:text-base`}>Download Android APK</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={onPreviewApp}
                  style={({ pressed, hovered }) =>
                    tw.style(
                      'min-h-[50px] px-5 py-3.5 rounded-2xl bg-white flex-row items-center justify-center gap-2 border border-slate-200 shadow-sm',
                      (pressed || hovered) && 'bg-slate-50'
                    )
                  }
                >
                  <Play size={16} color="#165A3E" fill="#165A3E" />
                  <Text style={tw`text-slate-800 font-bold text-sm sm:text-base`}>Try Demo in Browser</Text>
                </Pressable>
              </View>

              {/* Badges Bar */}
              <View style={tw`w-full flex-row flex-wrap items-center justify-center lg:justify-start gap-3 pt-3`}>
                <View style={tw`flex-row items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-sm`}>
                  <WifiOff size={16} color="#059669" />
                  <Text style={tw`text-xs font-semibold text-slate-500`}>100% Offline (Zero Network)</Text>
                </View>
                <View style={tw`flex-row items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-sm`}>
                  <Volume2 size={16} color="#E8892B" />
                  <Text style={tw`text-xs font-semibold text-slate-500`}>Voice Audio & Hindi Parser</Text>
                </View>
                <View style={tw`flex-row items-center gap-1.5 bg-white px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-sm`}>
                  <Globe size={16} color="#2563EB" />
                  <Text style={tw`text-xs font-semibold text-slate-500`}>Ol Chiki (ᱥᱟᱱᱛᱟᱲᱤ) & Ho</Text>
                </View>
              </View>
            </View>

            {/* Right Phone Mockup (lg:col-span-5) */}
            <View style={[tw`items-center`, isLg ? { flex: 5 } : tw`w-full`]}>
              <View style={tw`relative w-full max-w-[320px] sm:max-w-[340px] bg-slate-900 p-3 rounded-[42px] shadow-2xl border-4 border-slate-800`}>
                {/* Phone Speaker & Camera Notch */}
                <View pointerEvents="none" style={tw`absolute top-4 left-0 right-0 z-20 items-center`}>
                  <View style={tw`w-28 h-4 bg-slate-900 rounded-full flex-row items-center justify-center gap-2`}>
                    <View style={tw`w-10 h-1 bg-slate-800 rounded-full`} />
                    <View style={tw`w-2 h-2 rounded-full bg-slate-800`} />
                  </View>
                </View>

                {/* Phone Screen Container */}
                <View style={tw`relative bg-[#F8F9FA] rounded-[34px] overflow-hidden border border-slate-300/40 pt-6 pb-4`}>
                  {/* Simulated App Header */}
                  <View style={tw`bg-[#165A3E] px-4 py-3 flex-row items-center justify-between`}>
                    <View style={tw`flex-row items-center gap-2`}>
                      <View style={tw`w-7 h-7 rounded-lg bg-[#E8892B] items-center justify-center`}>
                        <Text style={tw`font-black text-sm text-white`}>₹</Text>
                      </View>
                      <View>
                        <Text style={tw`font-black text-xs leading-none text-white`}>सखी मंडल, जमशेदपुर</Text>
                        <Text style={tw`text-[9px] text-emerald-200 mt-0.5`}>सुंदरनगर • 12 सदस्य</Text>
                      </View>
                    </View>
                    <View style={tw`w-2 h-2 rounded-full bg-emerald-400`} />
                  </View>

                  {/* Simulated Content */}
                  <View style={tw`p-3.5 gap-3`}>
                    {/* Balance Card */}
                    <LinearGradient
                      colors={['#165A3E', '#0E3D2A']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={tw`rounded-2xl p-4 shadow-sm`}
                    >
                      <Text style={tw`text-[10px] font-bold text-emerald-200 uppercase`}>समूह कुल कोष (Balance)</Text>
                      <Text style={tw`text-2xl font-black mt-0.5 text-white`}>₹48,500</Text>
                      <View style={tw`mt-2 pt-2 border-t border-emerald-600/50 flex-row justify-between`}>
                        <Text style={tw`text-[10px] text-emerald-100`}>बचत: ₹36,000</Text>
                        <Text style={tw`text-[10px] text-amber-300`}>ऋण बाकी: ₹12,500</Text>
                      </View>
                    </LinearGradient>

                    {/* Member Attendance Simulation */}
                    <View style={tw`bg-white rounded-2xl p-3 border border-slate-200 shadow-sm gap-2`}>
                      <View style={tw`flex-row items-center justify-between gap-1`}>
                        <Text style={tw`shrink text-xs font-bold text-slate-800`}>साप्ताहिक बैठक (Weekly Roll Call)</Text>
                        <View style={tw`bg-emerald-50 px-2 py-0.5 rounded-full`}>
                          <Text style={tw`text-[10px] text-emerald-700 font-black`}>11/12 Present</Text>
                        </View>
                      </View>

                      <View style={tw`flex-row gap-1.5`}>
                        {MEMBERS.map((m) => (
                          <View
                            key={m.initials}
                            style={tw.style(
                              'flex-1 p-1.5 rounded-xl border items-center',
                              m.paid ? 'bg-emerald-50 border-emerald-300' : 'bg-rose-50 border-rose-300'
                            )}
                          >
                            <View style={tw.style('w-7 h-7 rounded-full items-center justify-center', m.avatar)}>
                              <Text style={tw`text-white font-black text-[10px]`}>{m.initials}</Text>
                            </View>
                            <Text numberOfLines={1} style={tw`text-[9px] font-bold text-slate-700 mt-1 text-center`}>
                              {m.name}
                            </Text>
                            <Text style={tw.style('text-[8px] font-black text-center', m.paid ? 'text-emerald-700' : 'text-rose-600')}>
                              {m.amount}
                            </Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    {/* Credit Score Gauge Simulation */}
                    <View style={tw`bg-amber-50/80 rounded-2xl p-3 border border-amber-200 flex-row items-center justify-between`}>
                      <View>
                        <Text style={tw`text-[10px] font-black text-amber-900 uppercase`}>समूह क्रेडिट स्कोर</Text>
                        <Text style={tw`text-lg font-black text-[#165A3E]`}>82 / 100</Text>
                        <Text style={tw`text-[9px] text-emerald-700 font-bold`}>बैंक लोन हेतु उत्तम स्थिति</Text>
                      </View>
                      <View style={tw`w-10 h-10 rounded-full bg-[#165A3E] items-center justify-center`}>
                        <Text style={tw`text-white font-black text-xs`}>A+</Text>
                      </View>
                    </View>
                  </View>

                  {/* Bottom App Bar Simulation */}
                  <View style={tw`mt-2 bg-white border-t border-slate-200 px-3 py-2 flex-row justify-around`}>
                    <View style={tw`items-center`}>
                      <View style={tw`w-1.5 h-1.5 rounded-full bg-[#165A3E] mb-0.5`} />
                      <Text style={tw`text-[9px] font-bold text-[#165A3E] text-center`}>होम</Text>
                    </View>
                    <View><Text style={tw`text-[9px] font-bold text-slate-400 text-center`}>बैठक</Text></View>
                    <View><Text style={tw`text-[9px] font-bold text-slate-400 text-center`}>ऋण</Text></View>
                    <View><Text style={tw`text-[9px] font-bold text-slate-400 text-center`}>रिपोर्ट</Text></View>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* 3. IMPACT STATS SECTION */}
        <View onLayout={saveSectionY('about')} style={tw`py-12 px-4 sm:px-6 bg-slate-50 border-t border-b border-slate-200/80`}>
          <View style={tw`w-full max-w-6xl self-center gap-8`}>
            <View style={tw`gap-2 max-w-2xl self-center`}>
              <Text style={tw`text-2xl sm:text-3xl font-black text-slate-900 tracking-tight text-center`}>
                Built for Jharkhand's Tribal Livelihoods
              </Text>
              <Text style={tw`text-xs sm:text-sm text-slate-600 font-medium text-center`}>
                Transforming traditional informal paper registers into verifiable, dispute-free digital books.
              </Text>
            </View>

            <View style={tw`gap-4`}>
              {chunk(STATS, gridCols).map((row, ri) => (
                <View key={ri} style={tw`flex-row gap-4`}>
                  {row.map((s) => (
                    <View key={s.title} style={tw`flex-1 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm`}>
                      <Text style={tw.style('text-3xl font-black mb-1', s.valueColor)}>{s.value}</Text>
                      <Text style={tw`text-sm font-bold text-slate-800`}>{s.title}</Text>
                      <Text style={tw`text-xs text-slate-500 mt-1 leading-relaxed`}>{s.desc}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* 4. INTERACTIVE 4 PILLARS OF LOW-LITERACY DESIGN */}
        <View onLayout={saveSectionY('features')} style={tw`w-full max-w-6xl self-center py-14 sm:py-20 px-4 sm:px-6 gap-10`}>
          <View style={tw`gap-2 max-w-2xl self-center items-center`}>
            <View style={tw`flex-row items-center gap-1.5 bg-emerald-50 px-3 py-1 rounded-full`}>
              <Text style={tw`text-xs font-bold text-[#165A3E] uppercase`}>Human-Centered Engineering</Text>
            </View>
            <Text style={tw`text-2xl sm:text-4xl font-black text-slate-900 tracking-tight text-center`}>
              Designed for Low-Literacy & Tribal Languages
            </Text>
            <Text style={tw`text-xs sm:text-sm text-slate-600 font-medium text-center`}>
              Designed from field observations of weekly Self-Help Group meetings in tribal villages.
            </Text>
          </View>

          {/* Feature Grid */}
          <View style={tw`gap-4`}>
            {chunk(FEATURES, gridCols).map((row, ri) => (
              <View key={ri} style={tw`flex-row gap-4`}>
                {row.map((f) => {
                  const Icon = f.icon;
                  return (
                    <View key={f.title} style={tw`flex-1 bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm justify-between`}>
                      <View>
                        <View style={tw.style('w-12 h-12 rounded-2xl items-center justify-center mb-4', f.iconBg)}>
                          <Icon size={24} color={f.iconColor} strokeWidth={2.2} />
                        </View>
                        <Text style={tw`font-extrabold text-base text-slate-900 mb-1.5`}>{f.title}</Text>
                        <Text style={tw`text-xs text-slate-600 leading-relaxed`}>{f.desc}</Text>
                      </View>
                      <View style={tw`mt-4 pt-3 border-t border-slate-100 flex-row items-center gap-1`}>
                        <Text style={[tw`text-[11px] font-bold`, { color: f.footerColor }]}>{f.footer}</Text>
                        <ChevronRight size={14} color={f.footerColor} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* 5. DOWNLOAD APK & INSTALLATION HUB */}
        <View onLayout={saveSectionY('install')} style={tw`py-14 sm:py-20 px-4 sm:px-6 bg-slate-50 border-t border-slate-200/80`}>
          <View style={tw`w-full max-w-4xl self-center gap-8`}>
            <View style={tw`gap-2`}>
              <Text style={tw`text-2xl sm:text-4xl font-black text-slate-900 tracking-tight text-center`}>
                Get the SakhiNidhi Android App
              </Text>
              <Text style={tw`text-xs sm:text-sm text-slate-600 font-medium text-center`}>
                Free, standalone Android APK designed to run on any smartphone without an internet connection.
              </Text>
            </View>

            {/* Main Download Card */}
            <View style={tw`bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md gap-6`}>
              <View style={tw`flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-slate-100`}>
                <View style={tw`w-full md:w-auto md:flex-1 gap-2 items-center md:items-start`}>
                  <View style={tw`flex-row items-center gap-2 bg-emerald-50 px-3 py-1 rounded-full`}>
                    <Smartphone size={14} color="#065F46" />
                    <Text style={tw`text-emerald-800 text-xs font-bold`}>Verified Release Build • v1.0.0</Text>
                  </View>
                  <Text style={tw`text-xl sm:text-2xl font-black text-slate-900 text-center md:text-left`}>
                    SakhiNidhi Native Android APK
                  </Text>
                  <Text style={tw`text-xs text-slate-500 font-medium text-center md:text-left`}>
                    Includes complete offline database, voice narration, PDF passbooks, and credit score calculator.
                  </Text>
                </View>

                {/* Action Buttons */}
                <View style={tw`items-center gap-2 shrink-0 w-full sm:w-auto`}>
                  <Pressable
                    accessibilityRole="link"
                    onPress={openApkDownload}
                    style={({ pressed, hovered }) =>
                      tw.style(
                        'w-full sm:w-auto min-h-[50px] px-8 py-3.5 rounded-2xl bg-[#165A3E] flex-row items-center justify-center gap-2 shadow-sm',
                        (pressed || hovered) && 'bg-[#124933]'
                      )
                    }
                  >
                    <Download size={20} color="#FFFFFF" strokeWidth={2.4} />
                    <Text style={tw`text-white font-black text-sm sm:text-base`}>Download APK</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="link"
                    onPress={() => openExternal(GITHUB_APK_URL)}
                    style={tw`flex-row items-center gap-1`}
                  >
                    {({ pressed, hovered }) => (
                      <>
                        <Text style={tw.style('text-[11px] underline', pressed || hovered ? 'text-[#165A3E]' : 'text-slate-500')}>
                          Backup: GitHub Releases Mirror
                        </Text>
                        <ExternalLink size={12} color={pressed || hovered ? '#165A3E' : '#64748B'} />
                      </>
                    )}
                  </Pressable>
                </View>
              </View>

              {/* Quick Install 4 Steps */}
              <View>
                <Text style={tw`text-xs font-black text-slate-400 uppercase tracking-wider mb-3`}>
                  How to Install on Android in 4 Steps
                </Text>
                <View style={tw`gap-3`}>
                  {chunk(INSTALL_STEPS, gridCols).map((row, ri) => (
                    <View key={ri} style={tw`flex-row gap-3`}>
                      {row.map((s) => (
                        <View key={s.num} style={tw`flex-1 p-3 bg-slate-50 rounded-2xl border border-slate-200/80`}>
                          <View style={tw`w-7 h-7 rounded-full bg-[#165A3E] items-center justify-center mb-2`}>
                            <Text style={tw`text-white font-black text-xs`}>{s.num}</Text>
                          </View>
                          <Text style={tw`font-bold text-xs text-slate-800`}>{s.title}</Text>
                          <Text style={tw`text-[11px] text-slate-500 mt-0.5`}>{s.desc}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* 6. FOOTER */}
        <View style={tw`py-8 px-4 sm:px-6 border-t border-slate-200 bg-white`}>
          <View style={tw`w-full max-w-6xl self-center flex-col sm:flex-row items-center justify-between gap-4`}>
            <View style={tw`flex-row items-center gap-2 shrink`}>
              <View style={tw`w-6 h-6 rounded-lg bg-[#165A3E] items-center justify-center`}>
                <Text style={tw`text-white font-black text-xs`}>₹</Text>
              </View>
              <Text style={tw`shrink text-xs text-slate-500`}>
                <Text style={tw`font-black text-slate-800`}>सखीनिधि (SakhiNidhi)</Text> • Idea Tribe 2026 Hackathon
              </Text>
            </View>

            <View style={tw`flex-row items-center gap-5`}>
              {/* Discreet portal link for Bank Officers */}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Restricted Access for Commercial Bank Branches"
                onPress={onOpenBankSecret}
                style={tw`flex-row items-center gap-1`}
              >
                {({ pressed, hovered }) => (
                  <>
                    <Landmark size={14} color="#94A3B8" />
                    <Text style={tw.style('text-[11px] font-semibold', pressed || hovered ? 'text-[#165A3E]' : 'text-slate-500')}>
                      Bank Officer Portal
                    </Text>
                  </>
                )}
              </Pressable>

              {/* In-Browser APK UI Preview */}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Test the mobile APK UI in your desktop browser"
                onPress={onPreviewApp}
                style={tw`flex-row items-center gap-1`}
              >
                {({ pressed, hovered }) => (
                  <>
                    <Smartphone size={14} color="#94A3B8" />
                    <Text style={tw.style('text-[11px] font-semibold', pressed || hovered ? 'text-[#165A3E]' : 'text-slate-500')}>
                      Launch App
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
