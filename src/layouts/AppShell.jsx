import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, ScrollView, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Calendar, HandCoins, UserCheck, FileText, Globe, Volume2, WifiOff, Check, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '../i18n/i18n';
import SpeakButton from '../components/SpeakButton';
import Toast from '../components/Toast';
import { LANGUAGES } from '../components/LanguageChips';
import { subscribeSyncStatus } from '../lib/sync';
import { triggerHaptic, playChime, speak } from '../lib/voice';
import { requestDevicePermissions, isDevicePermissionsGranted } from '../lib/permissions';
import tw from '../lib/tw';

const NAV_ITEMS = [
  { id: 'home', labelKey: 'nav.home', icon: Home },
  { id: 'meeting', labelKey: 'nav.meeting', icon: Calendar },
  { id: 'loans', labelKey: 'nav.loans', icon: HandCoins },
  { id: 'ckyc', labelKey: 'nav.ckyc', icon: UserCheck },
  { id: 'reports', labelKey: 'nav.reports', icon: FileText },
];

const NAV_HEIGHT = 64;

export default function AppShell({
  currentTab,
  onTabChange,
  group,
  onResetGroup,
  screenNarration = '',
  children
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [syncState, setSyncState] = useState({ isOnline: true, status: 'unconfigured' });
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(() => !isDevicePermissionsGranted());

  const handleGrantPermissions = async () => {
    triggerHaptic('success');
    const res = await requestDevicePermissions();
    setShowPermissionPrompt(false);
    if (res.success) {
      speak(t('permissions.granted_voice', 'स्पीकर, माइक और कैमरा तैयार हैं'), { lang: i18n.language || 'hi' });
    }
  };

  const currentLangCode = i18n.language || 'hi';
  const currentLangLabel = LANGUAGES.find(l => l.code === currentLangCode)?.label || 'हिन्दी';

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  // Each tab starts at the top, like a fresh page
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [currentTab]);

  const handleNavClick = (tabId) => {
    playChime('tap');
    triggerHaptic('tap');
    onTabChange(tabId);
  };

  const handleSelectLanguage = (code) => {
    playChime('tap');
    triggerHaptic('tap');
    changeAppLanguage(code);
    setShowLangMenu(false);

    // Instant audible confirmation in the newly selected language
    const voiceConfirmations = {
      hi: 'हिन्दी भाषा चुनी गई',
      sat: 'ᱥᱟᱱᱛᱟᱲᱤ ᱯᱟᱹᱨᱥᱤ ᱵᱟᱪᱷᱟᱣ ᱮᱱᱟ',
      ho: 'ᱦᱳ ᱡᱟᱜᱟᱨ ᱵᱟᱪᱷᱟᱣ ᱮᱱᱟ',
      mun: 'ᱢᱩᱱᱰᱟᱨᱤ ᱡᱟᱜᱟᱨ ᱵᱟᱪᱷᱟᱣ ᱮᱱᱟ',
      en: 'Language changed to English'
    };
    speak(voiceConfirmations[code] || 'भाषा बदल दी गई', { lang: code });
  };

  // Derive narration live from current active language
  const activeNarration = t(`narration.${currentTab}`, { defaultValue: screenNarration });
  const bottomPad = NAV_HEIGHT + Math.max(insets.bottom, 6);

  return (
    <View style={tw`flex-1 bg-[#F8F9FA]`}>
      {/* Top Bar */}
      <View style={[tw`bg-white border-b border-slate-200 shadow-sm z-30`, { paddingTop: insets.top }]}>
        <View style={tw`px-4 py-2.5 flex-row items-center justify-between gap-3 w-full max-w-4xl self-center`}>
          {/* Left: Group Brand */}
          <View style={tw`flex-row items-center gap-2.5 flex-1`}>
            <View style={tw`w-9 h-9 rounded-xl bg-[#165A3E] items-center justify-center shadow-sm`}>
              <Text style={tw`font-black text-lg text-white`}>₹</Text>
            </View>
            <View style={tw`flex-1`}>
              <View style={tw`flex-row items-center gap-1.5`}>
                <Text numberOfLines={1} style={tw`font-black text-sm text-slate-900 flex-shrink`}>
                  {group?.name || 'सखी मंडल, जमशेदपुर'}
                </Text>
                <View
                  style={tw.style('w-2 h-2 rounded-full', syncState.isOnline ? 'bg-emerald-500' : 'bg-amber-500')}
                  accessibilityLabel={syncState.isOnline ? 'Online' : 'Offline Safe'}
                />
                {onResetGroup ? (
                  <Pressable
                    onPress={onResetGroup}
                    hitSlop={6}
                    style={tw`bg-emerald-100 px-1.5 py-0.5 rounded`}
                  >
                    <Text style={tw`text-[9px] font-bold text-emerald-800`}>बदलें</Text>
                  </Pressable>
                ) : null}
              </View>
              <Text numberOfLines={1} style={tw`text-[11px] font-semibold text-slate-500`}>
                {group?.village || 'सुंदरनगर, पूर्वी सिंहभूम'}
              </Text>
            </View>
          </View>

          {/* Right: Language Pill + Speaker */}
          <View style={tw`flex-row items-center gap-1.5`}>
            <Pressable
              onPress={() => setShowLangMenu(true)}
              style={tw`h-8 px-2.5 rounded-full bg-slate-100 flex-row items-center gap-1 border border-slate-200`}
            >
              <Globe size={14} color="#165A3E" />
              <Text style={tw`text-slate-700 font-bold text-xs`}>{currentLangLabel}</Text>
              <Text style={tw`text-[9px] text-slate-400`}>▼</Text>
            </Pressable>

            <SpeakButton text={activeNarration} />
          </View>
        </View>

        {/* Permission Prompt Banner for Speaker, Mic and Camera */}
        {showPermissionPrompt ? (
          <View style={tw`bg-[#165A3E] px-3.5 py-1.5 flex-row items-center justify-between gap-2 border-t border-emerald-700/60`}>
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <Volume2 size={16} color="#FCD34D" />
              <Text numberOfLines={1} style={tw`text-xs font-bold text-white flex-1`}>
                {t('permissions.prompt', 'मोबाइल स्पीकर, माइक व कैमरा चालू करें')}
              </Text>
            </View>
            <View style={tw`flex-row items-center gap-1.5`}>
              <Pressable
                onPress={handleGrantPermissions}
                style={tw`bg-amber-400 px-2.5 py-1 rounded-xl shadow-sm`}
              >
                <Text style={tw`text-slate-900 font-black text-xs`}>{t('permissions.allow', 'अनुमति दें')}</Text>
              </Pressable>
              <Pressable onPress={() => setShowPermissionPrompt(false)} hitSlop={8} style={tw`p-1 rounded-lg`}>
                <X size={14} color="rgba(255,255,255,0.6)" />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Show offline banner ONLY when actually offline */}
        {!syncState.isOnline ? (
          <View style={tw`bg-[#E8892B] px-4 py-1.5 flex-row items-center justify-center gap-1.5`}>
            <WifiOff size={14} color="#FFFFFF" />
            <Text style={tw`text-white text-xs font-bold`}>{t('common.offline_notice')}</Text>
          </View>
        ) : null}
      </View>

      {/* Page Content */}
      <KeyboardAvoidingView style={tw`flex-1`} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={tw`flex-1`}
          contentContainerStyle={[tw`w-full max-w-4xl self-center px-3.5 py-4`, { paddingBottom: bottomPad + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom Navigation Bar - 5 tabs */}
      <View
        style={[
          tw`absolute bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-lg px-1 pt-1`,
          { paddingBottom: Math.max(insets.bottom, 6) }
        ]}
      >
        <View style={tw`flex-row w-full max-w-lg self-center`}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => handleNavClick(item.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={tw`flex-1 min-h-[52px] py-1 px-0.5 rounded-xl items-center justify-center`}
              >
                <View style={tw.style('p-1.5 rounded-xl', active ? 'bg-emerald-100/90' : 'bg-transparent')}>
                  <Icon size={20} strokeWidth={active ? 2.5 : 1.8} color={active ? '#165A3E' : '#64748B'} />
                </View>
                <Text
                  numberOfLines={1}
                  style={tw.style('text-[10px] text-center w-full px-0.5 mt-0.5 font-bold', active ? 'text-[#165A3E]' : 'text-slate-500')}
                >
                  {t(item.labelKey)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Language Menu */}
      <Modal transparent animationType="fade" visible={showLangMenu} onRequestClose={() => setShowLangMenu(false)} statusBarTranslucent>
        <Pressable style={tw`flex-1`} onPress={() => setShowLangMenu(false)}>
          <View style={[tw`absolute right-4 w-40 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5`, { top: insets.top + 52 }]}>
            {LANGUAGES.map((l) => (
              <Pressable
                key={l.code}
                onPress={() => handleSelectLanguage(l.code)}
                style={tw.style('px-3 py-2.5 flex-row items-center justify-between', currentLangCode === l.code && 'bg-emerald-50')}
              >
                <Text style={tw.style('text-sm font-bold', currentLangCode === l.code ? 'text-[#165A3E]' : 'text-slate-700')}>
                  {l.label}
                </Text>
                {currentLangCode === l.code ? <Check size={14} color="#165A3E" /> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      {/* Global Toast */}
      <Toast bottomOffset={bottomPad + 12} />
    </View>
  );
}
