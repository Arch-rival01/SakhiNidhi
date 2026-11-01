import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, ScrollView, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ArrowRight, ArrowLeft, Lock, Volume2, Mic, MicOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import tw from '../lib/tw';
import StepBar from '../components/StepBar';
import MemberAvatar from '../components/MemberAvatar';
import AmountKeypad from '../components/AmountKeypad';
import BigButton from '../components/BigButton';
import ConfirmDialog from '../components/ConfirmDialog';
import TripleConfirmationModal from '../components/TripleConfirmationModal';
import { db, logAudit } from '../lib/db';
import { splitRepayment, calculateMonthlyInterest } from '../lib/finance';
import { showToast } from '../components/Toast';
import { triggerHaptic, speak, playChime, startVoiceRecognition, stopVoiceRecognition, parseMeetingVoiceCommand } from '../lib/voice';

// 2-column member grid (web: grid grid-cols-2 gap-2.5)
const GRID_ITEM_WIDTH = '48.5%';

// iOS cannot present a new Modal while another one is still being dismissed,
// so the success popup after the keypad sheet closes is opened after the sheet's fade-out.
const MODAL_SWAP_DELAY = Platform.OS === 'ios' ? 400 : 0;

function DashedDivider() {
  // Single-side dashed borders don't render reliably on native; clip a full dashed box to 1px.
  return (
    <View style={{ height: 1, overflow: 'hidden' }}>
      <View style={tw`h-[2px] border border-dashed border-slate-200`} />
    </View>
  );
}

export default function Meeting({ group, onFinish }) {
  const { t, i18n } = useTranslation();
  const [currentStep, setCurrentStep] = useState(1);

  const [members, setMembers] = useState([]);
  const [activeLoans, setActiveLoans] = useState([]);

  // Attendance state: { memberId: 'present' | 'absent' }
  const [attendanceMap, setAttendanceMap] = useState({});

  // Savings state: { memberId: amount }
  const [savingsMap, setSavingsMap] = useState({});

  // Repayments state: { loanId: amount }
  const [repaymentsMap, setRepaymentsMap] = useState({});

  // Active Keypad modal
  const [keypadConfig, setKeypadConfig] = useState(null);
  const [keypadAmount, setKeypadAmount] = useState('');

  // Triple confirmation popup
  const [tripleModal, setTripleModal] = useState({ isOpen: false, type: 'success', title: '', spokenMessage: '', amount: null, details: '' });

  // Lock confirmation dialog
  const [showLockDialog, setShowLockDialog] = useState(false);

  // Live Speech Command State
  const [isListening, setIsListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState('');

  useEffect(() => {
    async function loadData() {
      const [allMembers, allLoans] = await Promise.all([
        db.members.toArray(),
        db.loans.where('status').equals('active').or('status').equals('overdue').toArray()
      ]);
      setMembers(allMembers);
      setActiveLoans(allLoans);

      const initialAtt = {};
      const initialSav = {};
      allMembers.forEach(m => {
        initialAtt[m.id] = 'present';
        initialSav[m.id] = group?.weeklySaving || 100;
      });
      setAttendanceMap(initialAtt);
      setSavingsMap(initialSav);
    }
    loadData();
  }, [group]);

  const openTripleModal = (config) => {
    if (MODAL_SWAP_DELAY > 0) {
      setTimeout(() => setTripleModal(config), MODAL_SWAP_DELAY);
    } else {
      setTripleModal(config);
    }
  };

  // Step 1: Attendance toggle
  const toggleAttendance = (memberId) => {
    setAttendanceMap(prev => {
      const current = prev[memberId];
      const next = current === 'present' ? 'absent' : 'present';
      playChime('tap');
      triggerHaptic('tap');
      return { ...prev, [memberId]: next };
    });
  };

  const handleMarkAllPresent = () => {
    playChime('success');
    triggerHaptic('tap');
    const all = {};
    members.forEach(m => { all[m.id] = 'present'; });
    setAttendanceMap(all);
  };

  // Step 2: Open keypad for saving
  const handleOpenSavingKeypad = (member) => {
    playChime('tap');
    setKeypadConfig({
      type: 'saving',
      member,
      currentAmount: String(savingsMap[member.id] || group?.weeklySaving || 100)
    });
    setKeypadAmount(String(savingsMap[member.id] || group?.weeklySaving || 100));
  };

  // Set default saving for all present members
  const handleSetAllDefaultSavings = () => {
    const def = group?.weeklySaving || 100;
    playChime('cash');
    triggerHaptic('success');
    const updated = { ...savingsMap };
    members.forEach(m => {
      if (attendanceMap[m.id] === 'present') {
        updated[m.id] = def;
      }
    });
    setSavingsMap(updated);
    speak(`सभी उपस्थित सदस्यों की ${def} रुपये बचत तय की गई`);
  };

  // Voice Command Action Processor
  const handleStartVoiceCommand = () => {
    if (isListening) {
      stopVoiceRecognition();
      setIsListening(false);
      setVoiceFeedback('');
      return;
    }

    setIsListening(true);
    setVoiceFeedback(t('meeting.listening', 'सुन रहे हैं... बोलिए'));
    triggerHaptic('tap');

    startVoiceRecognition({
      lang: i18n.language === 'en' ? 'en-IN' : 'hi-IN',
      onResult: ({ transcript }) => {
        stopVoiceRecognition();
        setIsListening(false);
        const command = parseMeetingVoiceCommand(transcript, members);
        const lang = i18n.language || 'hi';

        if (command.type === 'ALL_PRESENT') {
          handleMarkAllPresent();
          setVoiceFeedback(`✅ ${t('meeting.mark_all_present', 'सभी उपस्थित')}`);
          const allSpoken = {
            hi: 'सभी सदस्य उपस्थित दर्ज किए गए।',
            sat: 'ᱡᱚᱛᱚ ᱥᱚᱦᱮᱫ ᱦᱟᱡᱤᱨ ᱚᱞ ᱮᱱᱟ ᱾',
            ho: 'सोबेन सदस्य हाजिर दर्ज हुबाएना।',
            mun: 'सोबेन सदस्य हाजिर दर्ज जाना।',
            en: 'All members marked present.'
          };
          setTimeout(() => {
            speak(allSpoken[lang] || allSpoken.hi, { lang });
          }, 200);
        } else if (command.type === 'MEMBER_ATTENDANCE') {
          const m = command.member;
          const isPres = command.status === 'present';
          setAttendanceMap(prev => ({ ...prev, [m.id]: command.status }));
          playChime('tap');
          triggerHaptic('tap');
          setVoiceFeedback(`✅ ${m.name}: ${isPres ? t('meeting.mark_present', 'उपस्थित') : t('meeting.mark_absent', 'अनुपस्थित')}`);
          const attSpoken = {
            hi: `${m.name} ${isPres ? 'उपस्थित' : 'अनुपस्थित'} दर्ज हुई।`,
            sat: `${m.name} ${isPres ? 'ᱢᱮᱱᱟᱭᱟ' : 'ᱵᱟᱹᱱᱩᱜ-ᱮᱭᱟ'} ᱚᱞ ᱮᱱᱟ ᱾`,
            ho: `${m.name} ${isPres ? 'मेनाया' : 'बानूया'} दर्ज हुबाएना।`,
            mun: `${m.name} ${isPres ? 'मेनाइया' : 'बानूइया'} दर्ज जाना।`,
            en: `${m.name} marked ${isPres ? 'present' : 'absent'}.`
          };
          setTimeout(() => {
            speak(attSpoken[lang] || attSpoken.hi, { lang });
          }, 200);
        } else if (command.type === 'RECORD_SAVING') {
          const m = command.member;
          const amt = command.amount;
          setAttendanceMap(prev => ({ ...prev, [m.id]: 'present' }));
          setSavingsMap(prev => ({ ...prev, [m.id]: amt }));
          playChime('cash');
          triggerHaptic('success');
          setVoiceFeedback(`✅ ${m.name}: ₹${amt}`);
          const savingSpoken = {
            hi: `${m.name} की बचत ${amt} रुपये दर्ज हो गई।`,
            sat: `${m.name} ᱟᱜ ᱵᱟᱪᱟᱣ ${amt} ᱴᱟᱠᱟ ᱚᱞ ᱮᱱᱟ ᱾`,
            ho: `${m.name} आः बचत ${amt} टका दर्ज हुबाएना।`,
            mun: `${m.name} आः बचत ${amt} टका दर्ज जाना।`,
            en: `${m.name}'s savings ${amt} rupees recorded.`
          };
          setTimeout(() => {
            speak(savingSpoken[lang] || savingSpoken.hi, { lang });
          }, 200);
        } else if (command.type === 'NEXT_STEP') {
          setCurrentStep(prev => Math.min(prev + 1, 4));
          playChime('tap');
          setVoiceFeedback('अगला कदम ▶');
        } else if (command.type === 'PREV_STEP') {
          setCurrentStep(prev => Math.max(prev - 1, 1));
          playChime('tap');
          setVoiceFeedback('पिछला कदम ◀');
        } else if (command.type === 'LOCK_MEETING') {
          setShowLockDialog(true);
        } else {
          // Avoid feedback loop if transcript is empty, very short, or matches previous spoken phrase
          const clean = (transcript || '').trim();
          const isFeedbackEcho = clean.includes('बचत') || clean.includes('दर्ज') || clean.includes('रुपये') || clean.length < 2;
          if (clean && !isFeedbackEcho) {
            const notUnderstood = {
              hi: `'${clean}' नहीं समझा। नाम व राशि बोलें जैसे 'सीता 100'`,
              sat: `'${clean}' ᱵᱟᱝ ᱵᱩᱡᱷᱟᱹᱣ ᱞᱮᱱᱟ ᱾ 'ᱥᱤᱛᱟ 100' ᱞᱮᱠᱟ ᱢᱮᱱ ᱢᱮ ᱾`,
              ho: `'${clean}' का बुझावेना। 'सीता 100' लेखा कजी मे।`,
              mun: `'${clean}' का बुझाव जाना। 'सीता 100' लेखा कजी मे।`,
              en: `Could not understand '${clean}'. Say name and amount like 'Sita 100'.`
            };
            const msg = notUnderstood[lang] || notUnderstood.hi;
            setVoiceFeedback(msg);
            triggerHaptic('error');
            playChime('error');
            setTimeout(() => {
              speak(msg, { lang });
            }, 250);
          } else {
            setVoiceFeedback('');
          }
        }
      },
      onError: () => {
        setIsListening(false);
        setVoiceFeedback(i18n.language === 'en' ? 'Microphone error, please use keypad' : 'माइक शुरू नहीं हुआ, बटन से दर्ज करें');
      },
      onEnd: () => {
        setIsListening(false);
      }
    });
  };

  const handleConfirmSaving = (amt) => {
    const member = keypadConfig.member;
    setSavingsMap(prev => ({ ...prev, [member.id]: amt }));
    setKeypadConfig(null);

    const lang = i18n.language || 'hi';
    const spokenMap = {
      hi: `${member.name}, बचत ${amt} रुपये जमा हुए`,
      sat: `${member.name}, ᱵᱟᱪᱟᱣ ${amt} ᱴᱟᱠᱟ ᱡᱚᱢᱟ ᱮᱱᱟ`,
      ho: `${member.name}, बचत ${amt} टका जमा हुबाएना`,
      mun: `${member.name}, बचत ${amt} टका जमा जाना`,
      en: `${member.name}, savings ${amt} rupees recorded`
    };
    const spoken = spokenMap[lang] || spokenMap.hi;

    // Direct synchronous execution on button click
    playChime('cash');
    triggerHaptic('success');
    speak(spoken, { lang });

    openTripleModal({
      isOpen: true,
      type: 'success',
      title: `${member.name}`,
      spokenMessage: spoken,
      details: `${t('meeting.step_savings')}: ₹${amt}`,
      amount: amt
    });
  };

  // Step 3: Open keypad for loan repayment
  const handleOpenRepayKeypad = (loan, member) => {
    playChime('tap');
    const monthlyInt = calculateMonthlyInterest(loan.principal, loan.interestRate || 2);
    const suggestedEmi = Math.round(loan.principal / (loan.tenureMonths || 4)) + monthlyInt;

    setKeypadConfig({
      type: 'repay',
      loan,
      member,
      suggestedEmi,
      currentAmount: String(suggestedEmi)
    });
    setKeypadAmount(String(suggestedEmi));
  };

  const handleConfirmRepayment = (amt) => {
    const { loan, member } = keypadConfig;
    const monthlyInt = calculateMonthlyInterest(loan.principal, loan.interestRate || 2);
    const split = splitRepayment(amt, loan.principal, monthlyInt, loan.status === 'overdue' ? 20 : 0);

    setRepaymentsMap(prev => ({
      ...prev,
      [loan.id]: {
        amount: amt,
        memberId: member.id,
        principalPaid: split.principalPaid,
        interestPaid: split.interestPaid,
        finePaid: split.finePaid,
        remainingPrincipal: split.remainingPrincipal
      }
    }));
    setKeypadConfig(null);

    const lang = i18n.language || 'hi';
    const spokenMap = {
      hi: `${member.name}, किस्त ${amt} रुपये जमा हुई`,
      sat: `${member.name}, ᱠᱤᱥᱛᱤ ${amt} ᱴᱟᱠᱟ ᱡᱚᱢᱟ ᱮᱱᱟ`,
      ho: `${member.name}, किस्ती ${amt} टका जमा हुबाएना`,
      mun: `${member.name}, किस्ती ${amt} टका जमा जाना`,
      en: `${member.name}, loan repayment ${amt} rupees recorded`
    };
    const spoken = spokenMap[lang] || spokenMap.hi;

    // Direct synchronous execution on button click
    playChime('cash');
    triggerHaptic('success');
    speak(spoken, { lang });

    openTripleModal({
      isOpen: true,
      type: 'success',
      title: `${member.name}`,
      spokenMessage: spoken,
      details: `${t('loans.balance_principal')}: ₹${split.principalPaid} • ${t('loans.monthly_interest')}: ₹${split.interestPaid}`,
      amount: amt
    });
  };

  // Final Action: End & Lock Meeting
  const handleLockMeeting = async () => {
    setShowLockDialog(false);
    triggerHaptic('success');
    playChime('success');

    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const existingMeetings = await db.meetings.toArray();
      const meetingNumber = existingMeetings.length + 1;

      // 1. Create meeting entry
      const meetingId = await db.meetings.add({
        groupId: group?.id || 1,
        meetingNumber,
        meetingDate: todayStr,
        isLocked: true,
        lockedAt: new Date().toISOString(),
        synced: false
      });

      // 2. Save Attendance
      const attPromises = Object.entries(attendanceMap).map(([mId, status]) =>
        db.attendance.add({
          meetingId,
          memberId: Number(mId),
          status,
          date: todayStr,
          synced: false
        })
      );
      await Promise.all(attPromises);

      // 3. Save Savings
      const savPromises = Object.entries(savingsMap)
        .filter(([mId]) => attendanceMap[mId] === 'present')
        .map(([mId, amt]) =>
          db.savings.add({
            meetingId,
            memberId: Number(mId),
            amount: Number(amt),
            date: todayStr,
            reversed: false,
            synced: false
          })
        );
      await Promise.all(savPromises);

      // 4. Save Repayments & update active loans
      for (const [loanId, repayData] of Object.entries(repaymentsMap)) {
        await db.repayments.add({
          loanId: Number(loanId),
          memberId: repayData.memberId,
          meetingId,
          amount: repayData.amount,
          principalPaid: repayData.principalPaid,
          interestPaid: repayData.interestPaid,
          finePaid: repayData.finePaid || 0,
          date: todayStr,
          reversed: false,
          synced: false
        });

        if (repayData.remainingPrincipal <= 0) {
          await db.loans.update(Number(loanId), { status: 'paid' });
        }
      }

      await logAudit(group?.id || 1, 'LOCK_MEETING', 'meetings', meetingId, {
        meetingNumber,
        totalSavingsToday: Object.values(savingsMap).reduce((a, b) => a + Number(b), 0),
        totalRepaymentsToday: Object.values(repaymentsMap).reduce((a, b) => a + Number(b.amount), 0)
      });

      // Web fired canvas-confetti here; native celebrates with chime + haptic instead.
      playChime('success');
      triggerHaptic('success');
      showToast(t('meeting.meeting_completed'), 'success');

      setTimeout(() => {
        if (onFinish) onFinish();
      }, 1200);
    } catch (err) {
      console.error(err);
      showToast('Error saving meeting', 'error');
    }
  };

  const presentCount = Object.values(attendanceMap).filter(s => s === 'present').length;
  const totalSavingsToday = Object.entries(savingsMap)
    .filter(([mId]) => attendanceMap[mId] === 'present')
    .reduce((sum, [, amt]) => sum + (Number(amt) || 0), 0);

  const totalRepaymentsToday = Object.values(repaymentsMap)
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  useEffect(() => {
    return () => {
      stopVoiceRecognition();
    };
  }, []);

  const goToStep = (step) => {
    stopVoiceRecognition();
    setIsListening(false);
    setVoiceFeedback('');
    playChime('tap');
    triggerHaptic('tap');
    setCurrentStep(step);
  };

  const handleSpeakSummary = () => {
    const lang = i18n.language || 'hi';
    const summaryTexts = {
      hi: `बैठक सारांश: आज ${presentCount} सदस्य उपस्थित हैं। कुल बचत ${totalSavingsToday} रुपये और ऋण वापसी ${totalRepaymentsToday} रुपये जमा हुई।`,
      sat: `ᱫᱩᱯᱲᱩᱵ ᱥᱟᱨᱟᱝᱥ: ᱛᱮᱦᱮᱧ ${presentCount} ᱥᱚᱦᱮᱫ ᱦᱟᱡᱤᱨ ᱢᱮᱱᱟᱜ ᱠᱚᱣᱟ ᱾ ᱢᱩᱴᱷ ᱵᱟᱪᱟᱣ ${totalSavingsToday} ᱴᱟᱠᱟ ᱟᱨ ᱨᱤᱬ ᱨᱩᱣᱟᱹᱲ ${totalRepaymentsToday} ᱴᱟᱠᱟ ᱾`,
      ho: `मितिंग सारांश: तिशिंग ${presentCount} सदस्य हाजिर मेनाःकोवा। कुल बचत ${totalSavingsToday} टका आर लोन वापसी ${totalRepaymentsToday} टका।`,
      mun: `मीटिंग सारांश: तिशिंग ${presentCount} सदस्य हाजिर मेनाःकोवा। कुल बचत ${totalSavingsToday} टका आर ऋण वापसी ${totalRepaymentsToday} टका।`,
      en: `Meeting summary: ${presentCount} members present. Total savings ${totalSavingsToday} rupees, loan repayment ${totalRepaymentsToday} rupees.`
    };
    const text = summaryTexts[lang] || summaryTexts.hi;
    speak(text, { lang });
  };

  return (
    <View style={tw`w-full max-w-2xl self-center`}>
      {/* Step Indicator Bar (has its own mb-4) */}
      <StepBar
        currentStep={currentStep}
        onStepClick={(stepId) => goToStep(stepId)}
      />

      {/* STEP 1: ATTENDANCE */}
      {currentStep === 1 ? (
        <View style={tw`gap-4`}>
          <View style={tw`flex-row items-center justify-between gap-2`}>
            <View style={tw`flex-1`}>
              <Text style={tw`font-extrabold text-xl text-slate-800`}>
                1. {t('meeting.step_attendance')}
              </Text>
              <Text style={tw`text-xs font-semibold text-slate-500`}>
                {t('meeting.attendance_hint')}
              </Text>
            </View>
            <Pressable
              onPress={handleMarkAllPresent}
              accessibilityRole="button"
              style={({ pressed }) => [
                tw.style(
                  'px-3.5 py-2 rounded-xl border border-emerald-300/40',
                  pressed ? 'bg-[#165A3E]/20' : 'bg-[#165A3E]/10'
                ),
                pressed && { transform: [{ scale: 0.95 }] }
              ]}
            >
              <Text style={tw`text-xs font-bold text-[#165A3E]`}>
                {t('meeting.mark_all_present')}
              </Text>
            </Pressable>
          </View>

          <View style={tw`bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex-row items-center justify-between gap-2`}>
            <Text style={tw`font-bold text-emerald-900 text-xs flex-shrink`}>{t('meeting.total_attendance')}:</Text>
            <Text style={tw`font-extrabold text-emerald-800 text-base`}>
              {presentCount} / {members.length} {t('meeting.members_count')}
            </Text>
          </View>

          {/* Member Avatars Grid (2 columns) */}
          <View style={tw`flex-row flex-wrap justify-between gap-y-2.5`}>
            {members.map((m) => (
              <View key={m.id} style={[tw`flex-row`, { width: GRID_ITEM_WIDTH }]}>
                <MemberAvatar
                  name={m.name}
                  role={m.role}
                  avatarColor={m.avatarColor}
                  status={attendanceMap[m.id]}
                  onClick={() => toggleAttendance(m.id)}
                />
              </View>
            ))}
          </View>

          <View style={tw`pt-2`}>
            <BigButton onClick={() => goToStep(2)} icon={ArrowRight}>
              {t('meeting.next_savings')}
            </BigButton>
          </View>
        </View>
      ) : null}

      {/* STEP 2: MEMBER SAVINGS */}
      {currentStep === 2 ? (
        <View style={tw`gap-4`}>
          <View style={tw`gap-2`}>
            <View>
              <Text style={tw`font-extrabold text-xl text-slate-800`}>
                2. {t('meeting.step_savings')}
              </Text>
              <Text style={tw`text-xs font-semibold text-slate-500`}>
                {t('meeting.savings_hint')}
              </Text>
            </View>
            <View style={tw`flex-row items-center justify-between gap-3 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-sm`}>
              <Pressable
                onPress={handleSetAllDefaultSavings}
                accessibilityRole="button"
                style={({ pressed }) => [
                  tw.style(
                    'flex-shrink px-3 py-1.5 rounded-xl border border-emerald-300/40',
                    pressed ? 'bg-[#165A3E]/20' : 'bg-[#165A3E]/10'
                  ),
                  pressed && { transform: [{ scale: 0.95 }] }
                ]}
              >
                <Text style={tw`text-xs font-bold text-[#165A3E]`}>
                  {t('meeting.set_all_default', { amount: group?.weeklySaving || 100 })}
                </Text>
              </Pressable>
              <View style={tw`items-end pl-2 border-l border-slate-200`}>
                <Text style={tw`text-[10px] font-bold text-slate-500 uppercase text-right`}>{t('meeting.total_saved')}</Text>
                <Text style={tw`text-lg font-black text-emerald-800 leading-none text-right`}>₹{totalSavingsToday}</Text>
              </View>
            </View>
          </View>

          {/* Prominent "बोलकर बताएं" Quick Action Banner in Step 2 */}
          <LinearGradient
            colors={['#165A3E', '#0E3D2A']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={tw`p-3 rounded-2xl shadow-sm flex-row items-center justify-between gap-2.5 border border-emerald-700/60`}
          >
            <View style={tw`flex-row items-center gap-2.5 min-w-0 flex-1`}>
              <Pressable
                onPress={handleStartVoiceCommand}
                accessibilityRole="button"
                accessibilityLabel={t('meeting.voice_action', 'बोलकर बताएं')}
                style={({ pressed }) => [
                  tw.style(
                    'w-10 h-10 rounded-xl items-center justify-center shadow-sm',
                    isListening
                      ? 'bg-rose-500 border-2 border-rose-200'
                      : pressed
                      ? 'bg-amber-300'
                      : 'bg-amber-400'
                  ),
                  pressed && !isListening && { transform: [{ scale: 0.95 }] }
                ]}
              >
                {isListening ? <MicOff size={20} color="#FFFFFF" /> : <Mic size={20} color="#0F172A" />}
              </Pressable>
              <View style={tw`min-w-0 flex-1`}>
                <View style={tw`flex-row items-center gap-1.5 flex-wrap`}>
                  <Text numberOfLines={1} style={tw`font-black text-xs text-white flex-shrink`}>
                    {isListening ? t('meeting.listening', 'सुन रहे हैं... बोलिए') : t('meeting.voice_action', 'बोलकर बताएं')}
                  </Text>
                  <View style={tw`bg-amber-400 px-1 py-0.5 rounded`}>
                    <Text style={tw`text-[8px] font-black text-slate-900 uppercase`}>
                      बोलकर
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={tw`text-[10px] text-emerald-200 font-semibold mt-0.5`}>
                  {voiceFeedback || t('meeting.voice_hint_savings', 'बोलें: "सीता 100" या "पार्वती 50"')}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleStartVoiceCommand}
              accessibilityRole="button"
              style={({ pressed }) => [
                tw.style(
                  'px-3 py-1.5 rounded-xl shadow-sm',
                  isListening ? 'bg-rose-500' : pressed ? 'bg-emerald-50' : 'bg-white'
                ),
                pressed && { transform: [{ scale: 0.95 }] }
              ]}
            >
              <Text style={tw.style('font-black text-xs', isListening ? 'text-white' : 'text-[#165A3E]')}>
                {isListening ? t('meeting.speak_amount_stop', 'रुकें') : t('meeting.speak_amount_mic', 'बोलकर बताएं')}
              </Text>
            </Pressable>
          </LinearGradient>

          {/* Member Savings Cards Grid (2 columns) */}
          <View style={tw`flex-row flex-wrap justify-between gap-y-2.5`}>
            {members.map((m) => {
              const isPresent = attendanceMap[m.id] === 'present';
              const amt = isPresent ? savingsMap[m.id] : 0;
              return (
                <View
                  key={m.id}
                  style={[
                    tw.style('flex-row', !isPresent && 'opacity-40'),
                    { width: GRID_ITEM_WIDTH },
                    !isPresent && { pointerEvents: 'none' }
                  ]}
                >
                  <MemberAvatar
                    name={m.name}
                    role={m.role}
                    avatarColor={m.avatarColor}
                    status={isPresent ? 'present' : 'absent'}
                    amountDisplay={isPresent ? amt : null}
                    onClick={() => isPresent && handleOpenSavingKeypad(m)}
                  />
                </View>
              );
            })}
          </View>

          <View style={tw`flex-row gap-2.5 pt-2`}>
            <BigButton onClick={() => goToStep(1)} variant="secondary" fullWidth={false} style={tw`w-1/3`} icon={ArrowLeft}>
              {t('common.back')}
            </BigButton>
            <BigButton onClick={() => goToStep(3)} icon={ArrowRight} style={tw`flex-1`}>
              {t('meeting.next_repayments')}
            </BigButton>
          </View>
        </View>
      ) : null}

      {/* STEP 3: LOAN REPAYMENTS */}
      {currentStep === 3 ? (
        <View style={tw`gap-4`}>
          <View style={tw`flex-row items-center justify-between gap-2`}>
            <View style={tw`flex-1`}>
              <Text style={tw`font-extrabold text-xl text-slate-800`}>
                3. {t('meeting.step_repayments')}
              </Text>
              <Text style={tw`text-xs font-semibold text-slate-500`}>
                {t('meeting.repayments_hint')}
              </Text>
            </View>
            <View style={tw`items-end`}>
              <Text style={tw`text-xs font-bold text-slate-500 text-right`}>{t('loans.loan_repayment')}</Text>
              <Text style={tw`text-xl font-black text-[#165A3E] text-right`}>₹{totalRepaymentsToday}</Text>
            </View>
          </View>

          {activeLoans.length === 0 ? (
            <View style={tw`p-8 items-center bg-white rounded-3xl border border-slate-200`}>
              <Text style={tw`font-bold text-slate-500 text-sm text-center`}>{t('meeting.no_active_loans')}</Text>
            </View>
          ) : (
            <View style={tw`gap-2.5`}>
              {activeLoans.map((loan) => {
                const borrower = members.find(m => m.id === loan.memberId) || { name: 'सदस्य' };
                const monthlyInt = calculateMonthlyInterest(loan.principal, loan.interestRate || 2);
                const suggestedEmi = Math.round(loan.principal / (loan.tenureMonths || 4)) + monthlyInt;
                const repaymentDone = Boolean(repaymentsMap[loan.id]);

                return (
                  <View
                    key={loan.id}
                    style={tw.style(
                      'p-3.5 rounded-2xl border justify-between gap-3',
                      repaymentDone
                        ? 'bg-emerald-50 border-emerald-400'
                        : loan.status === 'overdue'
                        ? 'bg-red-50 border-red-300'
                        : 'bg-white border-slate-200'
                    )}
                  >
                    <View style={tw`flex-row items-center gap-3`}>
                      <View
                        style={[
                          tw`w-10 h-10 rounded-full items-center justify-center shadow-sm`,
                          { backgroundColor: borrower.avatarColor || '#165A3E' }
                        ]}
                      >
                        <Text style={tw`font-black text-white text-sm`}>
                          {borrower.name.substring(0, 2).toUpperCase()}
                        </Text>
                      </View>
                      <View style={tw`flex-1`}>
                        <Text style={tw`font-black text-base text-slate-800`}>{borrower.name}</Text>
                        <Text style={tw`text-xs font-semibold text-slate-600`}>
                          {t('loans.balance_principal')}: ₹{loan.principal} • {t('loans.monthly_interest')}: ₹{monthlyInt}
                        </Text>
                        {loan.status === 'overdue' ? (
                          <View style={tw`self-start bg-red-100 px-2 py-0.5 rounded-md mt-1`}>
                            <Text style={tw`text-[10px] font-extrabold text-red-700`}>
                              {t('loans.overdue_badge')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <View style={tw`flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200`}>
                      {repaymentDone ? (
                        <View style={tw`flex-row items-center gap-2`}>
                          <Check size={16} color="#059669" strokeWidth={3} />
                          <Text style={tw`text-emerald-800 font-black text-sm`}>
                            ₹{repaymentsMap[loan.id].amount} {t('common.done')}
                          </Text>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => handleOpenRepayKeypad(loan, borrower)}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            tw.style(
                              'min-h-[42px] px-4 rounded-xl shadow-sm flex-row items-center gap-1.5',
                              pressed ? 'bg-[#124933]' : 'bg-[#165A3E]'
                            ),
                            pressed && { transform: [{ scale: 0.95 }] }
                          ]}
                        >
                          <Text style={tw`text-white font-bold text-xs`}>
                            {t('meeting.take_emi')} (₹{suggestedEmi})
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <View style={tw`flex-row gap-2.5 pt-2`}>
            <BigButton onClick={() => goToStep(2)} variant="secondary" fullWidth={false} style={tw`w-1/3`} icon={ArrowLeft}>
              {t('common.back')}
            </BigButton>
            <BigButton onClick={() => goToStep(4)} icon={ArrowRight} style={tw`flex-1`}>
              {t('meeting.next_summary')}
            </BigButton>
          </View>
        </View>
      ) : null}

      {/* STEP 4: MEETING SUMMARY & LOCK */}
      {currentStep === 4 ? (
        <View style={tw`gap-4`}>
          <View style={tw`flex-row items-center justify-between gap-2`}>
            <Text style={tw`flex-1 font-extrabold text-xl text-slate-800`}>
              4. {t('meeting.step_summary')}
            </Text>
            <Pressable
              onPress={handleSpeakSummary}
              accessibilityRole="button"
              style={({ pressed }) => [
                tw.style(
                  'flex-row items-center gap-1.5 px-3 py-1.5 rounded-full',
                  pressed ? 'bg-[#165A3E]/20' : 'bg-[#165A3E]/10'
                )
              ]}
            >
              <Volume2 size={14} color="#165A3E" />
              <Text style={tw`text-xs font-bold text-[#165A3E]`}>{t('common.speak')}</Text>
            </Pressable>
          </View>

          {/* Grand Summary Card */}
          <View style={tw`bg-white rounded-3xl p-5 border border-[#165A3E]/30 shadow-sm gap-4`}>
            <View style={tw`flex-row gap-3 pb-4 border-b border-slate-100`}>
              <View style={tw`flex-1 bg-emerald-50 rounded-2xl p-3.5`}>
                <Text style={tw`text-xs font-bold text-emerald-800 uppercase`}>{t('meeting.step_attendance')}</Text>
                <Text style={tw`text-xl font-black text-emerald-900 mt-1`}>
                  {presentCount} / {members.length}
                </Text>
              </View>

              <View style={tw`flex-1 bg-amber-50 rounded-2xl p-3.5`}>
                <Text style={tw`text-xs font-bold text-amber-800 uppercase`}>{t('meeting.step_savings')}</Text>
                <Text style={tw`text-xl font-black text-amber-900 mt-1`}>
                  ₹{totalSavingsToday}
                </Text>
              </View>
            </View>

            <View style={tw`flex-row items-center justify-between gap-2 py-1`}>
              <Text style={tw`font-bold text-slate-600 text-sm flex-shrink`}>{t('meeting.step_repayments')}:</Text>
              <Text style={tw`font-extrabold text-slate-800 text-lg`}>₹{totalRepaymentsToday}</Text>
            </View>

            <View>
              <DashedDivider />
              <View style={tw`flex-row items-center justify-between gap-2 pt-3 pb-2`}>
                <Text style={tw`text-base font-black text-[#165A3E] flex-shrink`}>{t('home.total_savings')}:</Text>
                <Text style={tw`text-2xl font-black text-[#165A3E]`}>
                  ₹{totalSavingsToday + totalRepaymentsToday}
                </Text>
              </View>
            </View>
          </View>

          <View style={tw`flex-row gap-2.5 pt-2`}>
            <BigButton onClick={() => goToStep(3)} variant="secondary" fullWidth={false} style={tw`w-1/3`} icon={ArrowLeft}>
              {t('common.back')}
            </BigButton>
            <BigButton
              onClick={() => { playChime('tap'); setShowLockDialog(true); }}
              variant="turmeric"
              icon={Lock}
              style={tw`flex-1`}
            >
              {t('meeting.end_and_lock')}
            </BigButton>
          </View>
        </View>
      ) : null}

      {/* Keypad Modal (bottom sheet) */}
      {keypadConfig ? (
        <Modal
          transparent
          animationType="fade"
          visible
          onRequestClose={() => setKeypadConfig(null)}
          statusBarTranslucent
        >
          <View style={tw`flex-1 justify-end items-center bg-black/60`}>
            <SafeAreaView
              edges={['bottom']}
              style={[tw`w-full max-w-md bg-white rounded-t-3xl shadow-xl border-t border-slate-200`, { maxHeight: '94%' }]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                bounces={false}
                contentContainerStyle={tw`p-5 pb-8`}
              >
                <View style={tw`flex-row items-center justify-between mb-3`}>
                  <View style={tw`flex-row items-center gap-2.5 flex-1`}>
                    <View
                      style={[
                        tw`w-9 h-9 rounded-full items-center justify-center shadow-sm`,
                        { backgroundColor: keypadConfig.member?.avatarColor || '#165A3E' }
                      ]}
                    >
                      <Text style={tw`font-bold text-white text-xs`}>
                        {keypadConfig.member?.name.substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                    <View style={tw`flex-1`}>
                      <Text style={tw`font-black text-lg text-slate-800`}>{keypadConfig.member?.name}</Text>
                      <Text style={tw`text-xs font-bold text-slate-500`}>
                        {keypadConfig.type === 'saving' ? t('meeting.saving_amount') : t('loans.loan_repayment')}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => setKeypadConfig(null)}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={tw`p-1.5`}
                  >
                    {({ pressed }) => (
                      <Text style={tw.style('text-xs font-bold', pressed ? 'text-slate-700' : 'text-slate-400')}>
                        {t('common.cancel')}
                      </Text>
                    )}
                  </Pressable>
                </View>

                <AmountKeypad
                  value={keypadAmount}
                  onChange={setKeypadAmount}
                  onConfirm={(amt) => {
                    if (keypadConfig.type === 'saving') {
                      handleConfirmSaving(amt);
                    } else {
                      handleConfirmRepayment(amt);
                    }
                  }}
                  confirmLabel={t('common.confirm')}
                />
              </ScrollView>
            </SafeAreaView>
          </View>
        </Modal>
      ) : null}

      {/* Triple Confirmation Modal */}
      <TripleConfirmationModal
        isOpen={tripleModal.isOpen}
        type={tripleModal.type}
        title={tripleModal.title}
        spokenMessage={tripleModal.spokenMessage}
        details={tripleModal.details}
        amount={tripleModal.amount}
        onClose={() => setTripleModal(prev => ({ ...prev, isOpen: false }))}
      />

      {/* Confirm Lock Dialog */}
      <ConfirmDialog
        isOpen={showLockDialog}
        title={t('meeting.confirm_lock_title')}
        description={t('meeting.confirm_lock_desc')}
        voicePrompt={
          {
            hi: 'क्या आप बैठक समाप्त करके सभी हिसाब लॉक करना चाहती हैं?',
            sat: 'ᱪᱮᱫ ᱟᱢ ᱫᱩᱯᱲᱩᱵ ᱢᱩᱪᱟᱹᱫ ᱠᱟᱛᱮ ᱦᱤᱥᱟᱹᱵᱽ ᱞᱚᱠ ᱥᱟᱱᱟᱭᱮᱫ ᱢᱮᱭᱟ?',
            ho: 'चिमता आम मीटिंग मुचाद केते हिसाब लॉक सनम तना?',
            mun: 'चिमता आम मीटिंग मुचाद केते हिसाब लॉक सनम तना?',
            en: 'Do you want to end the meeting and lock all accounts?'
          }[i18n.language || 'hi'] || 'क्या आप बैठक समाप्त करके सभी हिसाब लॉक करना चाहती हैं?'
        }
        confirmText={t('meeting.end_and_lock')}
        cancelText={t('common.cancel')}
        onConfirm={handleLockMeeting}
        onCancel={() => setShowLockDialog(false)}
      />
    </View>
  );
}
