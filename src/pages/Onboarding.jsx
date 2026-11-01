import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, TextInput, ScrollView, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sparkles, Check, ArrowRight, ShieldCheck, Plus, Trash2, ChevronRight, ChevronDown, ArrowLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage } from '../i18n/i18n';
import BigButton from '../components/BigButton';
import { db, logAudit } from '../lib/db';
import { loadDemoData } from '../lib/demoData';
import { syncNow } from '../lib/sync';
import { localStore } from '../lib/storage';
import { showToast } from '../components/Toast';
import { triggerHaptic, speak, playChime } from '../lib/voice';
import tw from '../lib/tw';

const LANGUAGE_OPTIONS = [
  { code: 'hi', title: 'हिन्दी (Hindi)', desc: 'हिंदी में चलाएं और सुनें' },
  { code: 'sat', title: 'ᱥᱟᱱᱛᱟᱲᱤ (Santhali)', desc: 'ᱚᱞ ᱪᱤᱠᱤ ᱞᱤᱯᱤ ᱛᱮ ᱪᱟᱞᱟᱣ ᱢᱮ' },
  { code: 'ho', title: 'ᱦᱳ (Ho)', desc: 'हो भाषा रे चलाओ मे' },
  { code: 'mun', title: 'ᱢᱩᱱᱰᱟᱨᱤ (Mundari)', desc: 'मुण्डारी भाषा रे चलाओ मे' },
  { code: 'en', title: 'English', desc: 'Use in English language' }
];

const MEETING_DAYS = [
  { value: 'Thursday', label: 'गुरुवार (Thursday)' },
  { value: 'Friday', label: 'शुक्रवार (Friday)' },
  { value: 'Saturday', label: 'शनिवार (Saturday)' },
  { value: 'Sunday', label: 'रविवार (Sunday)' },
  { value: 'Monday', label: 'सोमवार (Monday)' },
  { value: 'Tuesday', label: 'मंगलवार (Tuesday)' },
  { value: 'Wednesday', label: 'बुधवार (Wednesday)' }
];

const INPUT_CLASS = 'w-full min-h-[52px] px-4 rounded-2xl border-2 border-slate-300 font-bold text-base bg-white text-slate-900';
const PLACEHOLDER_COLOR = '#94A3B8';

export default function Onboarding({ onComplete }) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState(1);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [existingGroups, setExistingGroups] = useState([]);
  const [isLoadingGroups, setIsLoadingGroups] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showDayPicker, setShowDayPicker] = useState(false);

  useEffect(() => {
    async function fetchGroups() {
      try {
        setIsLoadingGroups(true);
        // Pull groups from Supabase so groups formed on other devices show up
        await syncNow().catch(() => {});
        const local = await db.groups.toArray();
        setExistingGroups(local);
        if (local.length === 0) {
          setShowCreateForm(true);
        }
      } catch (err) {
        console.warn('Error loading groups:', err);
      } finally {
        setIsLoadingGroups(false);
      }
    }
    fetchGroups();
  }, []);

  // Form states
  const [selectedLang, setSelectedLang] = useState(i18n.language || 'hi');
  const [groupName, setGroupName] = useState('');
  const [village, setVillage] = useState('');
  const [meetingDay, setMeetingDay] = useState('Thursday');
  const [weeklySaving, setWeeklySaving] = useState(100);
  const [interestRate, setInterestRate] = useState(2);
  const [lateFine, setLateFine] = useState(10);
  const [pin, setPin] = useState('1234');

  const [members, setMembers] = useState([
    { name: 'Sita Hansda', role: 'leader', phone: '+919835123401', avatarColor: '#1B6B4A' },
    { name: 'Parvati Murmu', role: 'treasurer', phone: '+919835123402', avatarColor: '#E8892B' },
    { name: 'Malati Soren', role: 'member', phone: '+919835123403', avatarColor: '#2563EB' }
  ]);
  const [newMemberName, setNewMemberName] = useState('');

  const handleLanguagePick = (langCode) => {
    setSelectedLang(langCode);
    changeAppLanguage(langCode);
    triggerHaptic('tap');
  };

  const handleLoadDemo = async () => {
    try {
      setIsLoadingDemo(true);
      triggerHaptic('success');
      await loadDemoData();
      showToast('डेमो डेटा सफलतापूर्वक लोड हो गया! (Demo Loaded)', 'success');
      speak('सखी मंडल का 3 महीने का रिकॉर्ड लोड हो गया है।');
      setTimeout(() => {
        onComplete();
      }, 800);
    } catch (err) {
      console.error(err);
      showToast('डेमो लोड करने में त्रुटि', 'error');
    } finally {
      setIsLoadingDemo(false);
    }
  };

  const handleAddMember = () => {
    if (!newMemberName.trim()) return;
    const colors = ['#1B6B4A', '#E8892B', '#2563EB', '#7C3AED', '#DB2777', '#059669'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];
    setMembers([...members, {
      name: newMemberName.trim(),
      role: 'member',
      phone: '+919800000000',
      avatarColor: randomColor
    }]);
    setNewMemberName('');
    triggerHaptic('tap');
  };

  const handleRemoveMember = (idx) => {
    setMembers(members.filter((_, i) => i !== idx));
    triggerHaptic('tap');
  };

  const handlePickGroup = (grp) => {
    playChime('cash');
    triggerHaptic('success');
    localStore.setItem('sakhinidhi_selected_group_id', String(grp.id));
    showToast(`${grp.name} खोला गया`, 'success');
    speak(`${grp.name} सखी मंडल खोला गया।`);
    onComplete(grp);
  };

  const handleFinishOnboarding = async () => {
    try {
      triggerHaptic('success');
      // Save group
      const finalGroupName = groupName.trim() || 'सखी मंडल';
      const finalVillage = village.trim() || 'झारखंड';
      const groupId = await db.groups.add({
        name: finalGroupName,
        village: finalVillage,
        meetingDay,
        weeklySaving: Number(weeklySaving) || 100,
        interestRate: Number(interestRate) || 2,
        lateFine: Number(lateFine) || 10,
        maxLoanMultiple: 3,
        pin: pin || '1234',
        createdAt: new Date().toISOString(),
        synced: false
      });

      // Save members
      for (const m of members) {
        await db.members.add({
          groupId,
          name: m.name,
          role: m.role,
          phone: m.phone || '+919835123400',
          avatarColor: m.avatarColor,
          active: true,
          joinedDate: new Date().toISOString(),
          synced: false
        });
      }

      await logAudit(groupId, 'ONBOARDING_COMPLETED', 'groups', groupId, { groupName, village, membersCount: members.length });

      localStore.setItem('sakhinidhi_selected_group_id', String(groupId));

      // Immediately push to Supabase Cloud so all other phones receive it!
      syncNow().catch(err => console.warn('Cloud sync error on onboarding:', err));

      showToast('समूह खाता तैयार हो गया!', 'success');
      speak('समूह खाता तैयार हो गया है।');
      onComplete({ id: groupId, name: finalGroupName, village: finalVillage });
    } catch (err) {
      console.error(err);
      showToast('सहेजने में त्रुटि', 'error');
    }
  };

  const meetingDayLabel = (MEETING_DAYS.find(d => d.value === meetingDay) || MEETING_DAYS[0]).label;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={tw`flex-1 bg-[#FFF9F0]`}>
      <KeyboardAvoidingView style={tw`flex-1`} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={tw`flex-1`}
          contentContainerStyle={tw`flex-grow px-4 py-8`}
          keyboardShouldPersistTaps="handled"
        >
          <View style={tw`flex-1 w-full max-w-lg self-center justify-between`}>
            {/* Top Bar with Demo Button */}
            <View>
              <View style={tw`flex-row items-center justify-between gap-2 mb-6`}>
                <View style={tw`flex-row items-center gap-2`}>
                  <View style={tw`w-10 h-10 rounded-2xl bg-[#1B6B4A] items-center justify-center shadow`}>
                    <Text style={tw`text-white font-black text-xl`}>₹</Text>
                  </View>
                  <Text style={tw`font-black text-2xl text-[#1B6B4A]`}>सखीनिधि</Text>
                </View>

                <Pressable
                  onPress={handleLoadDemo}
                  disabled={isLoadingDemo}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    tw.style('flex-row items-center gap-1.5 bg-[#E8892B] px-3.5 py-2 rounded-2xl shadow-md', pressed && 'bg-[#d4781e]'),
                    pressed && { transform: [{ scale: 0.95 }] }
                  ]}
                >
                  <Sparkles size={16} color="#FFFFFF" />
                  <Text style={tw`text-white font-bold text-xs`}>{isLoadingDemo ? 'लोडिंग...' : 'Load Demo Data'}</Text>
                </Pressable>
              </View>

              {/* If existing groups exist and user has not clicked 'Create New', show Samiti Selection */}
              {existingGroups.length > 0 && !showCreateForm ? (
                <View style={tw`gap-4`}>
                  <View>
                    <Text style={tw`text-2xl font-black text-slate-800 mb-1`}>
                      सखी मंडल चुनें (Select Your Samiti)
                    </Text>
                    <Text style={tw`text-xs font-semibold text-slate-500`}>
                      क्लाउड या फोन में दर्ज समूह। जिस समिति का काम करना है उसे चुनें:
                    </Text>
                  </View>

                  <ScrollView
                    style={{ maxHeight: 380 }}
                    contentContainerStyle={tw`gap-2.5 pr-1`}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                  >
                    {existingGroups.map((grp) => (
                      <Pressable
                        key={grp.id}
                        onPress={() => handlePickGroup(grp)}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          tw.style(
                            'p-4 rounded-2xl border-2 border-emerald-500/40 bg-white shadow-sm flex-row items-center justify-between gap-3',
                            pressed && 'border-[#165A3E] bg-emerald-50'
                          ),
                          pressed && { transform: [{ scale: 0.98 }] }
                        ]}
                      >
                        <View style={tw`flex-row items-center gap-3 flex-1`}>
                          <View style={tw`w-11 h-11 rounded-2xl bg-[#165A3E] items-center justify-center shadow-sm`}>
                            <Text style={tw`text-white font-black text-lg`}>{grp.name?.charAt(0) || 'स'}</Text>
                          </View>
                          <View style={tw`flex-1`}>
                            <Text numberOfLines={1} style={tw`font-extrabold text-base text-slate-900`}>
                              {grp.name}
                            </Text>
                            <Text numberOfLines={1} style={tw`text-xs text-slate-500 font-semibold`}>
                              {`गांव: ${grp.village || 'झारखंड'}  •  `}
                              <Text style={tw`text-xs text-emerald-700 font-bold`}>{`बैठक: ${grp.meetingDay || 'Thursday'}`}</Text>
                            </Text>
                          </View>
                        </View>

                        <View style={tw`flex-row items-center gap-1 bg-emerald-100/90 px-3 py-2 rounded-xl`}>
                          <Text style={tw`text-[#165A3E] font-bold text-xs`}>खोलें</Text>
                          <ChevronRight size={16} color="#165A3E" />
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <View style={tw`pt-2`}>
                    <BigButton
                      onClick={() => {
                        playChime('tap');
                        setShowCreateForm(true);
                        setStep(1);
                      }}
                      icon={Plus}
                      variant="secondary"
                    >
                      + नया सखी मंडल / समूह बनाएं
                    </BigButton>
                  </View>
                </View>
              ) : (
                <>
                  {/* Wizard Progress Dots */}
                  <View style={tw`flex-row items-center justify-between mb-6`}>
                    {existingGroups.length > 0 ? (
                      <Pressable
                        onPress={() => setShowCreateForm(false)}
                        accessibilityRole="button"
                        hitSlop={8}
                        style={tw`flex-row items-center gap-1`}
                      >
                        {({ pressed }) => (
                          <>
                            <ArrowLeft size={14} color={pressed ? '#1E293B' : '#64748B'} />
                            <Text style={tw.style('text-xs font-bold', pressed ? 'text-slate-800' : 'text-slate-500')}>मौजूदा समूह देखें</Text>
                          </>
                        )}
                      </Pressable>
                    ) : null}
                    <View style={tw`flex-row items-center justify-center gap-2 mx-auto`}>
                      {[1, 2, 3, 4].map((s) => (
                        <View
                          key={s}
                          style={tw.style(
                            'h-2.5 rounded-full',
                            step === s ? 'w-8 bg-[#1B6B4A]' : step > s ? 'w-4 bg-emerald-600' : 'w-2.5 bg-slate-300'
                          )}
                        />
                      ))}
                    </View>
                  </View>

                  {/* Step 1: Language */}
                  {step === 1 ? (
                    <View>
                      <Text style={tw`text-2xl font-black text-slate-800 mb-1`}>
                        अपनी भाषा चुनें (Select Language)
                      </Text>
                      <Text style={tw`text-sm font-semibold text-slate-500 mb-6`}>
                        जिसमें आप ऐप चलाना और सुनना चाहती हैं।
                      </Text>

                      <View style={tw`gap-3 mb-8`}>
                        {LANGUAGE_OPTIONS.map((lang) => {
                          const isActive = selectedLang === lang.code;
                          return (
                            <Pressable
                              key={lang.code}
                              onPress={() => handleLanguagePick(lang.code)}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isActive }}
                              style={({ pressed }) => tw.style(
                                'w-full rounded-2xl flex-row items-center justify-between',
                                // ring-2 + border-2 on web -> a 4px border here (padding compensated)
                                isActive
                                  ? 'border-4 border-[#1B6B4A] bg-[#1B6B4A]/10 p-[14px]'
                                  : 'border-2 border-slate-200 bg-white p-4',
                                !isActive && pressed && 'bg-slate-50'
                              )}
                            >
                              <View style={tw`flex-1`}>
                                <Text style={tw`font-extrabold text-lg text-slate-800`}>{lang.title}</Text>
                                <Text style={tw`text-xs text-slate-500 font-medium`}>{lang.desc}</Text>
                              </View>
                              {isActive ? (
                                <View style={tw`w-7 h-7 rounded-full bg-[#1B6B4A] items-center justify-center`}>
                                  <Check size={16} color="#FFFFFF" strokeWidth={3} />
                                </View>
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </View>

                      <BigButton onClick={() => setStep(2)} icon={ArrowRight}>
                        {t('common.next')}
                      </BigButton>
                    </View>
                  ) : null}

                  {/* Step 2: Group Details */}
                  {step === 2 ? (
                    <View>
                      <Text style={tw`text-2xl font-black text-slate-800 mb-1`}>
                        समूह की जानकारी (Group Details)
                      </Text>
                      <Text style={tw`text-sm font-semibold text-slate-500 mb-6`}>
                        आपके स्वयं सहायता समूह के नियम।
                      </Text>

                      <View style={tw`gap-4 mb-8`}>
                        <View>
                          <Text style={tw`text-sm font-bold text-slate-700 mb-1`}>
                            समूह का नाम (Group Name)
                          </Text>
                          <TextInput
                            placeholder="उदा. जय माँ सरना सखी मंडल"
                            placeholderTextColor={PLACEHOLDER_COLOR}
                            value={groupName}
                            onChangeText={setGroupName}
                            style={tw.style(INPUT_CLASS)}
                          />
                        </View>

                        <View>
                          <Text style={tw`text-sm font-bold text-slate-700 mb-1`}>
                            गाँव / ब्लॉक (Village / Block)
                          </Text>
                          <TextInput
                            placeholder="उदा. सुंदरनगर, पूर्वी सिंहभूम"
                            placeholderTextColor={PLACEHOLDER_COLOR}
                            value={village}
                            onChangeText={setVillage}
                            style={tw.style(INPUT_CLASS)}
                          />
                        </View>

                        <View style={tw`flex-row gap-3`}>
                          <View style={tw`flex-1`}>
                            <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                              साप्ताहिक बचत (Weekly Saving)
                            </Text>
                            <View style={tw`relative`}>
                              <TextInput
                                keyboardType="number-pad"
                                value={String(weeklySaving)}
                                onChangeText={setWeeklySaving}
                                style={tw`w-full min-h-[52px] pl-8 pr-3 rounded-2xl border-2 border-slate-300 font-bold text-lg bg-white text-slate-900`}
                              />
                              <Text style={[tw`absolute left-3 top-3.5 font-bold text-base text-slate-500`, { pointerEvents: 'none' }]}>₹</Text>
                            </View>
                          </View>

                          <View style={tw`flex-1`}>
                            <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                              मासिक ब्याज % (Monthly Int.)
                            </Text>
                            <View style={tw`relative`}>
                              <TextInput
                                keyboardType="decimal-pad"
                                value={String(interestRate)}
                                onChangeText={setInterestRate}
                                style={tw`w-full min-h-[52px] pl-4 pr-8 rounded-2xl border-2 border-slate-300 font-bold text-lg bg-white text-slate-900`}
                              />
                              <Text style={[tw`absolute right-3 top-3.5 font-bold text-base text-slate-500`, { pointerEvents: 'none' }]}>%</Text>
                            </View>
                          </View>
                        </View>

                        <View style={tw`flex-row gap-3`}>
                          <View style={tw`flex-1`}>
                            <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                              देरी जुर्माना (Late Fine)
                            </Text>
                            <View style={tw`relative`}>
                              <TextInput
                                keyboardType="number-pad"
                                value={String(lateFine)}
                                onChangeText={setLateFine}
                                style={tw`w-full min-h-[52px] pl-8 pr-3 rounded-2xl border-2 border-slate-300 font-bold text-lg bg-white text-slate-900`}
                              />
                              <Text style={[tw`absolute left-3 top-3.5 font-bold text-base text-slate-500`, { pointerEvents: 'none' }]}>₹</Text>
                            </View>
                          </View>

                          <View style={tw`flex-1`}>
                            <Text style={tw`text-xs font-bold text-slate-700 mb-1`}>
                              बैठक का दिन (Meeting Day)
                            </Text>
                            <Pressable
                              onPress={() => setShowDayPicker(true)}
                              accessibilityRole="button"
                              style={tw`w-full min-h-[52px] px-3 rounded-2xl border-2 border-slate-300 bg-white flex-row items-center justify-between gap-1`}
                            >
                              <Text numberOfLines={1} style={tw`flex-1 font-bold text-base text-slate-900`}>{meetingDayLabel}</Text>
                              <ChevronDown size={16} color="#64748B" />
                            </Pressable>
                          </View>
                        </View>
                      </View>

                      <View style={tw`flex-row gap-3`}>
                        <BigButton onClick={() => setStep(1)} variant="secondary" fullWidth={false} style={tw`w-1/3`}>
                          {t('common.back')}
                        </BigButton>
                        <BigButton onClick={() => setStep(3)} icon={ArrowRight} fullWidth={false} style={tw`flex-1`}>
                          {t('common.next')}
                        </BigButton>
                      </View>
                    </View>
                  ) : null}

                  {/* Step 3: Members */}
                  {step === 3 ? (
                    <View>
                      <Text style={tw`text-2xl font-black text-slate-800 mb-1`}>
                        सदस्य सूची (Add Members)
                      </Text>
                      <Text style={tw`text-sm font-semibold text-slate-500 mb-4`}>
                        कुल {members.length} महिला सदस्य जुड़े हैं।
                      </Text>

                      {/* Quick Add input */}
                      <View style={tw`flex-row gap-2 mb-4`}>
                        <TextInput
                          placeholder="सदस्य का नाम लिखें..."
                          placeholderTextColor={PLACEHOLDER_COLOR}
                          value={newMemberName}
                          onChangeText={setNewMemberName}
                          onSubmitEditing={handleAddMember}
                          returnKeyType="done"
                          submitBehavior="submit"
                          style={tw`flex-1 min-h-[52px] px-4 rounded-2xl border-2 border-slate-300 font-bold text-base bg-white text-slate-900`}
                        />
                        <Pressable
                          onPress={handleAddMember}
                          accessibilityRole="button"
                          accessibilityLabel="Add member"
                          style={tw`min-h-[52px] px-4 rounded-2xl bg-[#1B6B4A] items-center justify-center shadow`}
                        >
                          <Plus size={24} color="#FFFFFF" />
                        </Pressable>
                      </View>

                      {/* List */}
                      <ScrollView
                        style={[tw`mb-8`, { maxHeight: 300 }]}
                        contentContainerStyle={tw`gap-2 pr-1`}
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                      >
                        {members.map((m, idx) => (
                          <View
                            key={idx}
                            style={tw`p-3 bg-white rounded-2xl border border-slate-200 shadow-sm flex-row items-center justify-between`}
                          >
                            <View style={tw`flex-row items-center gap-3 flex-1`}>
                              <View
                                style={[tw`w-10 h-10 rounded-full items-center justify-center`, { backgroundColor: m.avatarColor }]}
                              >
                                <Text style={tw`font-bold text-white text-sm`}>{m.name.substring(0, 2).toUpperCase()}</Text>
                              </View>
                              <View style={tw`flex-1`}>
                                <Text style={tw`font-bold text-slate-800 text-base`}>{m.name}</Text>
                                <Text style={tw`text-xs text-slate-500`}>{m.role === 'leader' ? 'Leader' : m.role === 'treasurer' ? 'Treasurer' : 'Member'}</Text>
                              </View>
                            </View>

                            {idx > 1 ? (
                              <Pressable
                                onPress={() => handleRemoveMember(idx)}
                                accessibilityRole="button"
                                accessibilityLabel="Remove member"
                                hitSlop={6}
                                style={tw`p-2 rounded-full`}
                              >
                                {({ pressed }) => <Trash2 size={16} color={pressed ? '#DC2626' : '#94A3B8'} />}
                              </Pressable>
                            ) : null}
                          </View>
                        ))}
                      </ScrollView>

                      <View style={tw`flex-row gap-3`}>
                        <BigButton onClick={() => setStep(2)} variant="secondary" fullWidth={false} style={tw`w-1/3`}>
                          {t('common.back')}
                        </BigButton>
                        <BigButton onClick={() => setStep(4)} icon={ArrowRight} fullWidth={false} style={tw`flex-1`}>
                          {t('common.next')}
                        </BigButton>
                      </View>
                    </View>
                  ) : null}

                  {/* Step 4: 4-digit PIN */}
                  {step === 4 ? (
                    <View>
                      <View style={tw`items-center mb-6`}>
                        <View style={tw`w-20 h-20 rounded-full bg-emerald-100 items-center justify-center mb-4`}>
                          <ShieldCheck size={40} color="#1B6B4A" />
                        </View>
                        <Text style={tw`text-2xl font-black text-slate-800 mb-1 text-center`}>
                          4-अंकों का गुप्त पिन (Treasurer PIN)
                        </Text>
                        <Text style={tw`text-sm font-semibold text-slate-500 max-w-xs text-center`}>
                          बैठक लॉक करने और खाता सुरक्षित रखने के लिए। (डिफ़ॉल्ट: 1234)
                        </Text>
                      </View>

                      <View style={tw`items-center mb-8`}>
                        <TextInput
                          secureTextEntry
                          keyboardType="number-pad"
                          maxLength={4}
                          value={pin}
                          onChangeText={setPin}
                          style={tw`w-48 h-16 py-0 text-center text-4xl tracking-widest font-black rounded-2xl border-4 border-[#1B6B4A] bg-white text-slate-900`}
                        />
                      </View>

                      <View style={tw`flex-row gap-3`}>
                        <BigButton onClick={() => setStep(3)} variant="secondary" fullWidth={false} style={tw`w-1/3`}>
                          {t('common.back')}
                        </BigButton>
                        <BigButton onClick={handleFinishOnboarding} icon={Check} fullWidth={false} style={tw`flex-1`}>
                          खाता शुरू करें (Get Started)
                        </BigButton>
                      </View>
                    </View>
                  ) : null}
                </>
              )}
            </View>

            {/* Footer Info */}
            <Text style={tw`text-center text-xs text-slate-400 mt-6`}>
              SakhiNidhi • Tribe 2026 Hackathon • 100% Free & Offline
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Meeting day picker (replaces the web <select>) */}
      <Modal
        transparent
        animationType="fade"
        visible={showDayPicker}
        onRequestClose={() => setShowDayPicker(false)}
        statusBarTranslucent
      >
        <Pressable style={tw`flex-1 bg-black/50 items-center justify-center px-6`} onPress={() => setShowDayPicker(false)}>
          <Pressable style={tw`w-full max-w-sm bg-white rounded-3xl p-4 shadow-xl`} onPress={() => {}}>
            <Text style={tw`text-base font-black text-slate-800 mb-3 px-1`}>बैठक का दिन (Meeting Day)</Text>
            <View style={tw`gap-1.5`}>
              {MEETING_DAYS.map((d) => {
                const isActive = meetingDay === d.value;
                return (
                  <Pressable
                    key={d.value}
                    onPress={() => {
                      setMeetingDay(d.value);
                      setShowDayPicker(false);
                      triggerHaptic('tap');
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    style={({ pressed }) => tw.style(
                      'min-h-[48px] px-4 rounded-2xl flex-row items-center justify-between border-2',
                      isActive ? 'border-[#1B6B4A] bg-[#1B6B4A]/10' : 'border-slate-200 bg-white',
                      !isActive && pressed && 'bg-slate-50'
                    )}
                  >
                    <Text style={tw`font-bold text-base text-slate-800`}>{d.label}</Text>
                    {isActive ? <Check size={18} color="#1B6B4A" strokeWidth={3} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
