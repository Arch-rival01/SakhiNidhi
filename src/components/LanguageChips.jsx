import React from 'react';
import { ScrollView, Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '../i18n/i18n';
import { triggerHaptic } from '../lib/voice';
import tw from '../lib/tw';

export const LANGUAGES = [
  { code: 'hi', label: 'हिन्दी' },
  { code: 'sat', label: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'ho', label: 'ᱦᱳ (Ho)' },
  { code: 'mun', label: 'ᱢᱩᱱᱰᱟᱨᱤ' },
  { code: 'en', label: 'EN' }
];

/**
 * LanguageChips: Persistent language selector chips. Instant switch without reload.
 */
export default function LanguageChips() {
  const { i18n } = useTranslation();
  const currentLang = i18n.language || 'hi';

  const handleSelect = (code) => {
    triggerHaptic('tap');
    changeAppLanguage(code);
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={tw`items-center gap-1.5 py-1`}>
      {LANGUAGES.map((lang) => {
        const isActive = currentLang === lang.code;
        return (
          <Pressable
            key={lang.code}
            onPress={() => handleSelect(lang.code)}
            style={tw.style(
              'min-h-[36px] px-2.5 py-1 rounded-xl justify-center',
              isActive ? 'bg-[#E8892B] shadow-sm' : 'bg-white/20'
            )}
          >
            <Text style={tw.style('text-xs font-bold', isActive ? 'text-white' : 'text-[#FFF9F0]')}>
              {lang.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
