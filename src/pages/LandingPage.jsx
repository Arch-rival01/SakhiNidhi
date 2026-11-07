import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Download,
  ShieldCheck,
  WifiOff,
  Volume2,
  Users,
  CheckCircle2,
  Award,
  Smartphone,
  Globe,
  Landmark,
  FileText,
  ArrowRight,
  Sparkles,
  QrCode,
  Play,
  Check,
  ExternalLink,
  ChevronRight,
  Heart,
  Calendar,
  HandCoins,
  ShieldAlert,
  Zap,
  Layers,
  Cpu
} from 'lucide-react';
import { showToast } from '../components/Toast';
import { playChime, triggerHaptic } from '../lib/voice';

// ColorOS Aquamorphic Spring Physics Constants
const colorOsSpring = {
  type: 'spring',
  stiffness: 320,
  damping: 26,
  mass: 0.85
};

const colorOsGentle = {
  type: 'spring',
  stiffness: 220,
  damping: 22
};

const colorOsSnappy = {
  type: 'spring',
  stiffness: 450,
  damping: 30
};

export default function LandingPage({ onDownload, onOpenBankSecret, onPreviewApp }) {
  const [activePreviewTab, setActivePreviewTab] = useState('meeting');

  const handleDirectApkDownload = () => {
    playChime('cash');
    triggerHaptic('success');
    showToast('Android APK डाउनलोड शुरू हो रहा है...', 'success');
    const link = document.createElement('a');
    link.href = '/downloads/sakhinidhi.apk';
    link.download = 'SakhiNidhi.apk';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const scrollToAbout = () => {
    const el = document.getElementById('about-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToFeatures = () => {
    const el = document.getElementById('features-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const scrollToInstall = () => {
    const el = document.getElementById('install-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen aquamorphic-bg text-slate-800 font-sans selection:bg-[#165A3E] selection:text-white relative overflow-hidden">
      {/* Dynamic Ambient Background Water-Glow Orbs (ColorOS Aquamorphic depth) */}
      <div className="absolute top-[-10%] left-[-10%] w-[550px] h-[550px] rounded-full bg-emerald-300/20 blur-[130px] pointer-events-none animate-coloros-float" />
      <div className="absolute top-[25%] right-[-10%] w-[500px] h-[500px] rounded-full bg-amber-300/15 blur-[120px] pointer-events-none animate-coloros-float" style={{ animationDelay: '-3s' }} />
      <div className="absolute bottom-[10%] left-[20%] w-[600px] h-[600px] rounded-full bg-sky-300/15 blur-[140px] pointer-events-none animate-coloros-float" style={{ animationDelay: '-5s' }} />

      {/* 1. FLOATING COLOROS AQUAMORPHIC NAVBAR */}
      <header className="sticky top-2 sm:top-4 z-50 px-2.5 sm:px-6 max-w-6xl mx-auto">
        <motion.nav
          initial={{ y: -30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={colorOsSpring}
          className="aquamorphic-glass-glow rounded-[22px] sm:rounded-[28px] px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between shadow-[0_12px_40px_-10px_rgba(22,90,62,0.1)] gap-2"
        >
          {/* Logo & Brand */}
          <motion.div
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="flex items-center gap-2 sm:gap-3 cursor-pointer min-w-0"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-[#165A3E] via-[#1b6b4a] to-[#0E3D2A] text-white flex items-center justify-center font-black text-base sm:text-xl shadow-[0_4px_16px_rgba(22,90,62,0.3)] shrink-0">
              ₹
            </div>
            <div className="min-w-0">
              <span className="font-black text-sm sm:text-lg tracking-tight text-slate-900 block leading-tight truncate">
                सखीनिधि <span className="text-[#165A3E] font-extrabold text-xs sm:text-base">(SakhiNidhi)</span>
              </span>
              <span className="hidden sm:block text-[10px] text-emerald-800 font-bold tracking-wide truncate">
                Idea Tribe 2026 • Women-led Enterprises
              </span>
            </div>
          </motion.div>

          {/* Center Nav Links (Pills with fluid hover) */}
          <div className="hidden md:flex items-center gap-2 p-1 rounded-full bg-slate-100/60 backdrop-blur-md border border-white/50 text-xs font-bold text-slate-600">
            <button
              type="button"
              onClick={scrollToAbout}
              className="px-4 py-2 rounded-full hover:bg-white hover:text-[#165A3E] hover:shadow-xs transition-all active:scale-95"
            >
              About Platform
            </button>
            <button
              type="button"
              onClick={scrollToFeatures}
              className="px-4 py-2 rounded-full hover:bg-white hover:text-[#165A3E] hover:shadow-xs transition-all active:scale-95"
            >
              Features
            </button>
            <button
              type="button"
              onClick={scrollToInstall}
              className="px-4 py-2 rounded-full hover:bg-white hover:text-[#165A3E] hover:shadow-xs transition-all active:scale-95"
            >
              Installation
            </button>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              transition={colorOsSnappy}
              onClick={onPreviewApp}
              className="hidden sm:flex h-10 px-4 rounded-2xl bg-white/80 hover:bg-white text-[#165A3E] font-bold text-xs items-center gap-1.5 border border-emerald-200/60 shadow-xs"
            >
              <Smartphone className="w-4 h-4 text-[#165A3E]" />
              <span>Launch Web App</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.04, y: -2 }}
              whileTap={{ scale: 0.95 }}
              transition={colorOsSnappy}
              onClick={handleDirectApkDownload}
              className="h-9 sm:h-10 px-3.5 sm:px-5 rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#165A3E] to-[#124933] text-white font-black text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 shadow-[0_8px_20px_rgba(22,90,62,0.25)] cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
              <span>Download APK</span>
            </motion.button>
          </div>
        </motion.nav>
      </header>

      {/* 2. HERO SECTION WITH COLOROS FLUID CARDS & INTERACTIVE MOCKUP */}
      <section className="relative pt-8 pb-12 sm:pt-20 sm:pb-24 px-3 sm:px-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center">
          {/* Left Hero Content */}
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={colorOsGentle}
            className="lg:col-span-7 text-center lg:text-left space-y-4 sm:space-y-6"
          >
            {/* Pulsing Pill Badge */}
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={colorOsSpring}
              className="inline-flex items-center gap-2 aquamorphic-pill px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-bold text-[#165A3E] shadow-2xs max-w-full"
            >
              <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
              <span className="truncate">Idea Tribe 2026 • Rural Digital Finance</span>
            </motion.div>

            {/* Headline */}
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-slate-900 leading-[1.18] tracking-tight break-words">
              Offline-First Accounting for{' '}
              <span className="bg-gradient-to-r from-[#165A3E] via-[#1f7c55] to-[#E8892B] bg-clip-text text-transparent inline-block">
                Rural Women SHGs
              </span>
            </h1>

            {/* Subheading */}
            <p className="text-xs sm:text-base text-slate-600 font-medium leading-relaxed max-w-xl mx-auto lg:mx-0 px-1 sm:px-0">
              Transforming tribal Self-Help Group meetings into verifiable, dispute-free digital books. 100% offline, audio-guided in 5 indigenous languages, and distributed as a free native Android APK.
            </p>

            {/* CTAs with Spring Physics */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-2.5 sm:gap-4 pt-2 w-full max-w-md mx-auto lg:mx-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={colorOsSnappy}
                onClick={handleDirectApkDownload}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-[52px] px-6 sm:px-7 py-3 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-[#E8892B] to-[#d4781e] text-white font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-[0_10px_25px_-5px_rgba(232,137,43,0.4)] cursor-pointer"
              >
                <Download className="w-5 h-5 stroke-[2.5]" />
                <span>Download Android APK</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.03, y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={colorOsSnappy}
                onClick={onPreviewApp}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-[52px] px-5 sm:px-6 py-3 rounded-2xl sm:rounded-3xl aquamorphic-glass hover:bg-white text-slate-800 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xs"
              >
                <Play className="w-4 h-4 text-[#165A3E] fill-[#165A3E]" />
                <span>Try Demo in Browser</span>
              </motion.button>
            </div>

            {/* Badges Bar (ColorOS Frosted Pills) */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-1.5 sm:gap-2.5 pt-2 text-[11px] sm:text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5 aquamorphic-pill px-3 py-1.5 shadow-2xs">
                <WifiOff className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>100% Offline (No Internet)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 aquamorphic-pill px-3 py-1.5 shadow-2xs">
                <Volume2 className="w-3.5 h-3.5 text-[#E8892B] shrink-0" />
                <span>Audio Read-Aloud Voice</span>
              </span>
              <span className="inline-flex items-center gap-1.5 aquamorphic-pill px-3 py-1.5 shadow-2xs">
                <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Ol Chiki (ᱥᱟᱱᱛᱟᱲᱤ) & Ho</span>
              </span>
            </div>
          </motion.div>

          {/* Right Phone Mockup with Butter-Smooth Interactive Screen */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={colorOsSpring}
            className="lg:col-span-5 flex justify-center w-full"
          >
            <div className="relative w-full max-w-[290px] xs:max-w-[315px] sm:max-w-[345px] bg-slate-900 p-2 sm:p-3 rounded-[38px] sm:rounded-[46px] shadow-[0_25px_60px_-15px_rgba(15,23,42,0.4)] border-4 border-slate-800 ring-1 ring-slate-700/50 mx-auto">
              {/* Phone Speaker & Camera Notch */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 w-28 h-4 bg-slate-900 rounded-full z-20 flex items-center justify-center gap-2">
                <div className="w-10 h-1 bg-slate-800 rounded-full" />
                <div className="w-2 h-2 rounded-full bg-slate-800" />
              </div>

              {/* Phone Screen Container */}
              <div className="relative bg-[#F8F9FA] rounded-[34px] sm:rounded-[38px] overflow-hidden border border-slate-300/40 text-slate-900 text-left pt-5 sm:pt-6 pb-3 sm:pb-4">
                {/* Simulated Header */}
                <div className="bg-gradient-to-r from-[#165A3E] to-[#1a6646] text-white px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#E8892B] flex items-center justify-center font-black text-xs sm:text-sm text-white shrink-0">
                      ₹
                    </div>
                    <div className="min-w-0">
                      <div className="font-black text-[11px] sm:text-xs leading-none truncate">सखी मंडल, जमशेदपुर</div>
                      <div className="text-[8.5px] sm:text-[9px] text-emerald-200 mt-0.5 truncate">सुंदरनगर • 12 सदस्य</div>
                    </div>
                  </div>
                  <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                </div>

                {/* Interactive Simulated Tabs */}
                <div className="p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3">
                  {/* Interactive Tab Switcher */}
                  <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-xl text-[9px] sm:text-[10px] font-bold text-slate-600">
                    <button
                      type="button"
                      onClick={() => setActivePreviewTab('meeting')}
                      className={`flex-1 py-1 rounded-lg transition-all ${activePreviewTab === 'meeting' ? 'bg-white text-[#165A3E] shadow-2xs' : 'hover:text-slate-900'}`}
                    >
                      बैठक
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePreviewTab('loans')}
                      className={`flex-1 py-1 rounded-lg transition-all ${activePreviewTab === 'loans' ? 'bg-white text-[#165A3E] shadow-2xs' : 'hover:text-slate-900'}`}
                    >
                      ऋण
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePreviewTab('ckyc')}
                      className={`flex-1 py-1 rounded-lg transition-all ${activePreviewTab === 'ckyc' ? 'bg-white text-[#165A3E] shadow-2xs' : 'hover:text-slate-900'}`}
                    >
                      CKYC
                    </button>
                  </div>

                  <AnimatePresence mode="wait">
                    {activePreviewTab === 'meeting' && (
                      <motion.div
                        key="meeting"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={colorOsSnappy}
                        className="space-y-2 sm:space-y-2.5"
                      >
                        {/* Balance Card */}
                        <div className="bg-gradient-to-br from-[#165A3E] to-[#0E3D2A] text-white rounded-2xl p-3 sm:p-4 shadow-sm">
                          <span className="text-[9px] sm:text-[10px] font-bold text-emerald-200 uppercase">समूह कुल कोष (Fund Balance)</span>
                          <div className="text-xl sm:text-2xl font-black mt-0.5">₹48,500</div>
                          <div className="mt-2 pt-2 border-t border-emerald-600/50 flex justify-between text-[9px] sm:text-[10px] text-emerald-100">
                            <span>बचत: ₹36,000</span>
                            <span className="text-amber-300">ऋण बकाया: ₹12,500</span>
                          </div>
                        </div>

                        {/* Member Roll Call Simulation */}
                        <div className="bg-white rounded-2xl p-2.5 sm:p-3 border border-slate-200 shadow-2xs space-y-2">
                          <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-slate-800">
                            <span>साप्ताहिक बैठक हाजिरी</span>
                            <span className="text-[9px] sm:text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-black">
                              11/12 Present
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 text-center">
                            <div className="p-1 sm:p-1.5 bg-emerald-50 rounded-xl border border-emerald-300 min-w-0">
                              <div className="w-6 h-6 sm:w-7 sm:h-7 mx-auto rounded-full bg-[#165A3E] text-white font-black text-[9px] sm:text-[10px] flex items-center justify-center">SH</div>
                              <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-700 block truncate mt-0.5">सीता</span>
                              <span className="text-[8px] font-black text-emerald-700 block">₹100</span>
                            </div>
                            <div className="p-1 sm:p-1.5 bg-emerald-50 rounded-xl border border-emerald-300 min-w-0">
                              <div className="w-6 h-6 sm:w-7 sm:h-7 mx-auto rounded-full bg-amber-600 text-white font-black text-[9px] sm:text-[10px] flex items-center justify-center">PM</div>
                              <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-700 block truncate mt-0.5">पार्वती</span>
                              <span className="text-[8px] font-black text-emerald-700 block">₹100</span>
                            </div>
                            <div className="p-1 sm:p-1.5 bg-emerald-50 rounded-xl border border-emerald-300 min-w-0">
                              <div className="w-6 h-6 sm:w-7 sm:h-7 mx-auto rounded-full bg-purple-600 text-white font-black text-[9px] sm:text-[10px] flex items-center justify-center">MS</div>
                              <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-700 block truncate mt-0.5">मालोती</span>
                              <span className="text-[8px] font-black text-emerald-700 block">₹100</span>
                            </div>
                            <div className="p-1 sm:p-1.5 bg-emerald-50 rounded-xl border border-emerald-300 min-w-0">
                              <div className="w-6 h-6 sm:w-7 sm:h-7 mx-auto rounded-full bg-blue-600 text-white font-black text-[9px] sm:text-[10px] flex items-center justify-center">ST</div>
                              <span className="text-[8.5px] sm:text-[9px] font-bold text-slate-700 block truncate mt-0.5">सुमित्रा</span>
                              <span className="text-[8px] font-black text-emerald-700 block">₹100</span>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {activePreviewTab === 'loans' && (
                      <motion.div
                        key="loans"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={colorOsSnappy}
                        className="space-y-2.5"
                      >
                        <div className="bg-amber-50 rounded-2xl p-3.5 border border-amber-200">
                          <span className="text-[10px] font-black text-amber-900 uppercase">चालू ऋण (Active Loans)</span>
                          <div className="text-xl font-black text-amber-950 mt-0.5">₹12,500 (3 सदस्य)</div>
                          <p className="text-[10px] text-amber-800 mt-1">ब्याज दर: 2% मासिक • ऑटो-रिपेमेंट किश्त गणना</p>
                        </div>
                        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-2xs space-y-1.5 text-xs">
                          <div className="flex justify-between items-center font-bold">
                            <span>सीता हांसदा (बकरी पालन)</span>
                            <span className="text-emerald-700 font-black">₹5,000</span>
                          </div>
                          <div className="flex justify-between items-center text-[10px] text-slate-500">
                            <span>किश्त: ₹1,250 + ₹100 ब्याज</span>
                            <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-bold">नियमित</span>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {activePreviewTab === 'ckyc' && (
                      <motion.div
                        key="ckyc"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={colorOsSnappy}
                        className="space-y-2.5"
                      >
                        <div className="bg-emerald-50 rounded-2xl p-3.5 border border-emerald-200">
                          <span className="text-[10px] font-black text-emerald-900 uppercase">NABARD CKYC स्थिति</span>
                          <div className="text-xl font-black text-[#165A3E] mt-0.5">10/12 सदस्य सत्यापित</div>
                          <p className="text-[10px] text-emerald-700 mt-1">आधार, फ़ोटो व डिजिटल हस्ताक्षर संलग्न</p>
                        </div>
                        <div className="bg-white rounded-2xl p-2.5 border border-slate-200 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <div>
                              <div className="font-bold">सत्यापित CKYC Dossier</div>
                              <div className="text-[9px] text-slate-400">बैंक लिंकेज तैयार</div>
                            </div>
                          </div>
                          <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">Valid</span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Credit Score Gauge Simulation */}
                  <div className="aquamorphic-glass rounded-2xl p-3 border border-slate-200 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-black text-slate-700 uppercase">समूह क्रेडिट स्कोर</span>
                      <div className="text-lg font-black text-[#165A3E]">82 / 100 (A+)</div>
                      <span className="text-[9px] text-emerald-700 font-bold">बैंक लोन हेतु उत्तम स्थिति</span>
                    </div>
                    <div className="w-10 h-10 rounded-2xl bg-[#165A3E] text-white flex items-center justify-center font-black text-xs shadow-xs">
                      A+
                    </div>
                  </div>
                </div>

                {/* Bottom App Bar Simulation */}
                <div className="mt-1 bg-white/90 border-t border-slate-200 px-3 py-2 flex justify-around text-center text-[9px] font-bold text-slate-400">
                  <div className="text-[#165A3E]">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#165A3E] mx-auto mb-0.5" />
                    <span>होम</span>
                  </div>
                  <div><span>बैठक</span></div>
                  <div><span>ऋण</span></div>
                  <div><span>रिपोर्ट</span></div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 3. IMPACT STATS SECTION WITH AQUAMORPHIC GLASS CARDS */}
      <section id="about-section" className="py-12 sm:py-16 px-3 sm:px-6 relative">
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-10">
          <div className="text-center space-y-2.5 max-w-2xl mx-auto px-2">
            <span className="text-xs font-bold text-[#165A3E] uppercase tracking-wider bg-emerald-50 px-3.5 py-1.5 rounded-full inline-block">
              Mission & Impact
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight break-words">
              Built for Jharkhand's Tribal Livelihoods
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Bridging the digital divide for 35 Lakh+ tribal women who save weekly in remote village tolas.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
            <motion.div
              whileHover={{ y: -6, transition: colorOsSnappy }}
              className="aquamorphic-glass p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-1.5 sm:space-y-2"
            >
              <div className="text-2xl sm:text-4xl font-black text-[#165A3E]">3.2 Lakh+</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900">Tribal SHGs in Jharkhand</div>
              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                Operating under JSLPS across 24 districts, with weekly savings in remote tolas.
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -6, transition: colorOsSnappy }}
              className="aquamorphic-glass p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-1.5 sm:space-y-2"
            >
              <div className="text-2xl sm:text-4xl font-black text-[#E8892B]">35 Lakh+</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900">Rural Women Members</div>
              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                Empowering women through micro-savings, internal lending, and micro-enterprises.
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -6, transition: colorOsSnappy }}
              className="aquamorphic-glass p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-1.5 sm:space-y-2"
            >
              <div className="text-2xl sm:text-4xl font-black text-sky-600">0 Server Cost</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900">Offline-First Engine</div>
              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                Runs on local Dexie storage. Zero mandatory server bills or monthly API dependencies.
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -6, transition: colorOsSnappy }}
              className="aquamorphic-glass p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-1.5 sm:space-y-2"
            >
              <div className="text-2xl sm:text-4xl font-black text-purple-600">100 / 100</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900">Bank Credit Score</div>
              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                6-parameter scoring enables commercial banks to sanction credit linkage instantly.
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 4. 4 PILLARS OF HUMAN-CENTERED DESIGN (ColorOS Interactive Cards) */}
      <section id="features-section" className="py-12 sm:py-24 px-3 sm:px-6 max-w-6xl mx-auto space-y-8 sm:space-y-12">
        <div className="text-center space-y-2.5 max-w-2xl mx-auto px-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#165A3E] bg-emerald-50 px-3.5 py-1.5 rounded-full uppercase">
            Human-Centered Engineering
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight break-words">
            Designed for Low-Literacy & Indigenous Dialects
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 font-medium">
            Designed from direct field observations of weekly Self-Help Group meetings in tribal villages.
          </p>
        </div>

        {/* Feature Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {/* Card 1 */}
          <motion.div
            whileHover={{ y: -8, scale: 1.01 }}
            transition={colorOsSnappy}
            className="aquamorphic-glass p-4 sm:p-6 rounded-[22px] sm:rounded-[30px] flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 text-[#165A3E] flex items-center justify-center mb-3.5 sm:mb-5 shadow-xs">
                <Users className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 mb-1.5">Avatar-First UI</h3>
              <p className="text-[11.5px] sm:text-xs text-slate-600 leading-relaxed">
                No complex dropdowns or small form fields. Every member has a clear face avatar with color-coded initials. Attendance is marked with a single tap.
              </p>
            </div>
            <div className="mt-4 pt-2.5 border-t border-slate-100 text-[10.5px] sm:text-[11px] font-bold text-emerald-800 flex items-center gap-1">
              <span>Single-tap roll call</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </motion.div>

          {/* Card 2 */}
          <motion.div
            whileHover={{ y: -8, scale: 1.01 }}
            transition={colorOsSnappy}
            className="aquamorphic-glass p-4 sm:p-6 rounded-[22px] sm:rounded-[30px] flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-50 text-[#E8892B] flex items-center justify-center mb-3.5 sm:mb-5 shadow-xs">
                <Volume2 className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 mb-1.5">Voice & Instant Chime</h3>
              <p className="text-[11.5px] sm:text-xs text-slate-600 leading-relaxed">
                Every calculation and balance speaks aloud. Spoken Hindi number phrases like <em>"do sau"</em> or <em>"paanch sau"</em> automatically transcribe into ₹200 and ₹500.
              </p>
            </div>
            <div className="mt-4 pt-2.5 border-t border-slate-100 text-[10.5px] sm:text-[11px] font-bold text-[#E8892B] flex items-center gap-1">
              <span>Zero-lag audio feedback</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </motion.div>

          {/* Card 3 */}
          <motion.div
            whileHover={{ y: -8, scale: 1.01 }}
            transition={colorOsSnappy}
            className="aquamorphic-glass p-4 sm:p-6 rounded-[22px] sm:rounded-[30px] flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3.5 sm:mb-5 shadow-xs">
                <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 mb-1.5">Triple Confirmation</h3>
              <p className="text-[11.5px] sm:text-xs text-slate-600 leading-relaxed">
                Financial trust is critical. Every savings entry triggers triple confirmation: an animated green tick mark, audio read-back, and device vibration.
              </p>
            </div>
            <div className="mt-4 pt-2.5 border-t border-slate-100 text-[10.5px] sm:text-[11px] font-bold text-blue-700 flex items-center gap-1">
              <span>Sight • Sound • Haptic</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </motion.div>

          {/* Card 4 */}
          <motion.div
            whileHover={{ y: -8, scale: 1.01 }}
            transition={colorOsSnappy}
            className="aquamorphic-glass p-4 sm:p-6 rounded-[22px] sm:rounded-[30px] flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center mb-3.5 sm:mb-5 shadow-xs">
                <Globe className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 mb-1.5">Ol Chiki & Indigenous Scripts</h3>
              <p className="text-[11.5px] sm:text-xs text-slate-600 leading-relaxed">
                Full multilingual support for Santhali (Ol Chiki ᱥᱟᱱᱛᱟᱲᱤ), Ho (ᱦᱳ), Mundari (ᱢᱩᱱᱰᱟᱨᱤ), Hindi, and English with Google Noto Sans typography.
              </p>
            </div>
            <div className="mt-4 pt-2.5 border-t border-slate-100 text-[10.5px] sm:text-[11px] font-bold text-purple-800 flex items-center gap-1">
              <span>5 language engines</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </motion.div>
        </div>
      </section>

      {/* 5. DOWNLOAD APK & INSTALLATION HUB */}
      <section id="install-section" className="py-12 sm:py-24 px-3 sm:px-6 relative">
        <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
          <div className="text-center space-y-2.5 px-2">
            <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider bg-emerald-50 px-3.5 py-1.5 rounded-full inline-block">
              Verified Production APK
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight break-words">
              Get the SakhiNidhi Android App
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Free, standalone Android APK designed to run on any smartphone without an internet connection.
            </p>
          </div>

          {/* Main Download Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={colorOsSpring}
            className="aquamorphic-glass-glow rounded-[26px] sm:rounded-[36px] p-4 sm:p-10 space-y-6 sm:space-y-8 shadow-[0_20px_50px_-15px_rgba(22,90,62,0.12)]"
          >
            <div className="flex flex-col md:flex-row items-center justify-between gap-5 sm:gap-6 pb-5 sm:pb-6 border-b border-slate-200/80">
              <div className="space-y-2 text-center md:text-left">
                <div className="inline-flex items-center gap-2 bg-emerald-100/80 text-emerald-900 px-3 py-1 rounded-full text-xs font-bold">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Verified Release Build • v1.0.0</span>
                </div>
                <h3 className="text-xl sm:text-3xl font-black text-slate-900 break-words">
                  SakhiNidhi Native Android APK
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 font-medium">
                  Includes complete offline database, voice narration, PDF passbooks, and credit score calculator.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col items-center gap-2.5 flex-shrink-0 w-full sm:w-auto">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  transition={colorOsSnappy}
                  onClick={handleDirectApkDownload}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-[52px] px-6 sm:px-8 py-3 rounded-2xl bg-gradient-to-r from-[#165A3E] to-[#124933] text-white font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-[0_8px_25px_rgba(22,90,62,0.3)] cursor-pointer"
                >
                  <Download className="w-5 h-5 stroke-[2.5]" />
                  <span>Download APK</span>
                </motion.button>

                <a
                  href="https://github.com/Arch-rival01/SakhiNidhi/releases/download/latest/SakhiNidhi.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-slate-500 hover:text-[#165A3E] underline flex items-center gap-1 text-center"
                >
                  <span>Backup: GitHub Releases Mirror</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Quick Install 4 Steps */}
            <div>
              <div className="text-xs font-black text-slate-400 uppercase tracking-wider mb-3.5 sm:mb-4">
                How to Install on Android in 4 Steps
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <motion.div whileHover={{ y: -3 }} className="p-3.5 sm:p-4 bg-white/70 rounded-xl sm:rounded-2xl border border-slate-200/60 shadow-2xs">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#165A3E] text-white flex items-center justify-center font-black text-xs mb-2">
                    1
                  </div>
                  <div className="font-bold text-xs text-slate-900">Download APK</div>
                  <div className="text-[10.5px] sm:text-[11px] text-slate-500 mt-0.5">Click the download button above.</div>
                </motion.div>

                <motion.div whileHover={{ y: -3 }} className="p-3.5 sm:p-4 bg-white/70 rounded-xl sm:rounded-2xl border border-slate-200/60 shadow-2xs">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#165A3E] text-white flex items-center justify-center font-black text-xs mb-2">
                    2
                  </div>
                  <div className="font-bold text-xs text-slate-900">Open File</div>
                  <div className="text-[10.5px] sm:text-[11px] text-slate-500 mt-0.5">Tap the notification or Downloads folder.</div>
                </motion.div>

                <motion.div whileHover={{ y: -3 }} className="p-3.5 sm:p-4 bg-white/70 rounded-xl sm:rounded-2xl border border-slate-200/60 shadow-2xs">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#165A3E] text-white flex items-center justify-center font-black text-xs mb-2">
                    3
                  </div>
                  <div className="font-bold text-xs text-slate-900">Allow Unknown Apps</div>
                  <div className="text-[10.5px] sm:text-[11px] text-slate-500 mt-0.5">Toggle permission in Android Settings.</div>
                </motion.div>

                <motion.div whileHover={{ y: -3 }} className="p-3.5 sm:p-4 bg-white/70 rounded-xl sm:rounded-2xl border border-slate-200/60 shadow-2xs">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#165A3E] text-white flex items-center justify-center font-black text-xs mb-2">
                    4
                  </div>
                  <div className="font-bold text-xs text-slate-900">Install & Run Offline</div>
                  <div className="text-[10.5px] sm:text-[11px] text-slate-500 mt-0.5">Tap Install. Works 100% without internet!</div>
                </motion.div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 6. COLOROS FROSTED FOOTER */}
      <footer className="py-8 sm:py-10 px-3 sm:px-6 border-t border-slate-200/60 aquamorphic-glass text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-5 text-center sm:text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-[#165A3E] text-white flex items-center justify-center font-black text-xs shadow-xs shrink-0">
              ₹
            </div>
            <div>
              <span className="font-black text-slate-800">सखीनिधि (SakhiNidhi)</span> • Idea Tribe 2026
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-4 sm:gap-6 text-[11px]">
            {/* Discreet portal link for Bank Officers */}
            <button
              type="button"
              onClick={onOpenBankSecret}
              className="text-slate-500 hover:text-[#165A3E] transition-colors flex items-center gap-1.5 font-semibold"
              title="Restricted Access for Commercial Bank Branches"
            >
              <Landmark className="w-4 h-4 text-slate-400" />
              <span>Bank Officer Portal</span>
            </button>

            {/* In-Browser APK UI Preview */}
            <button
              type="button"
              onClick={onPreviewApp}
              className="text-slate-500 hover:text-[#165A3E] transition-colors flex items-center gap-1.5 font-semibold"
              title="Test the mobile APK UI in your desktop browser"
            >
              <Smartphone className="w-4 h-4 text-slate-400" />
              <span>Launch App</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
