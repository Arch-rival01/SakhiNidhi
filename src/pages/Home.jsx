import React, { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Calendar, PiggyBank, HandCoins, FileText, AlertTriangle, Send, ChevronRight, Award, Volume2, UserCheck } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/db';
import { calculateFundBalance } from '../lib/finance';
import { calculateGroupCreditScore } from '../lib/score';
import { sendSmsNotification, formatSmsMessage } from '../lib/sms';
import { showToast } from '../components/Toast';
import { triggerHaptic, speak, playChime } from '../lib/voice';
import tw from '../lib/tw';

const pressScale = (pressed, scale) => (pressed ? { transform: [{ scale }] } : null);

/** One of the 4 primary action tiles (2x2 grid on the web). */
function ActionTile({ onPress, icon: Icon, iconBox, iconColor, badge, title, subtitle }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        tw`flex-1 p-3 rounded-2xl bg-white border border-slate-200 shadow-sm`,
        pressScale(pressed, 0.97)
      ]}
    >
      <View style={tw`flex-row items-center justify-between mb-2.5`}>
        <View style={tw.style('w-10 h-10 rounded-xl items-center justify-center', iconBox)}>
          <Icon size={20} strokeWidth={2.2} color={iconColor} />
        </View>
        {badge}
      </View>
      <Text numberOfLines={1} style={tw`font-black text-slate-900 text-sm leading-tight`}>
        {title}
      </Text>
      <Text numberOfLines={1} style={tw`text-[11px] text-slate-500 font-semibold mt-0.5`}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

export default function Home({ onNavigate, group }) {
  const { t, i18n } = useTranslation();
  const [balanceData, setBalanceData] = useState({ fundBalance: 0, totalSavings: 0, loansOutstanding: 0 });
  const [lastMeeting, setLastMeeting] = useState(null);
  const [overdueLoans, setOverdueLoans] = useState([]);
  const [membersMap, setMembersMap] = useState({});
  const [scoreData, setScoreData] = useState(null);

  useEffect(() => {
    async function loadHomeData() {
      try {
        const [members, meetings, attendance, savings, loans, repayments, fines] = await Promise.all([
          db.members.toArray(),
          db.meetings.toArray(),
          db.attendance.toArray(),
          db.savings.toArray(),
          db.loans.toArray(),
          db.repayments.toArray(),
          db.fines.toArray()
        ]);

        const mMap = {};
        members.forEach(m => { mMap[m.id] = m; });
        setMembersMap(mMap);

        const fundCalc = calculateFundBalance({ savings, repayments, loans, fines });
        setBalanceData(fundCalc);

        if (meetings.length > 0) {
          const sorted = [...meetings].sort((a, b) => new Date(b.meetingDate) - new Date(a.meetingDate));
          setLastMeeting(sorted[0]);
        }

        const overdue = loans.filter(l => l.status === 'overdue');
        setOverdueLoans(overdue);

        const score = calculateGroupCreditScore({ members, meetings, attendance, savings, loans, repayments });
        setScoreData(score);
      } catch (err) {
        console.error(err);
      }
    }

    loadHomeData();
  }, []);

  const handleSendReminderSms = (loan) => {
    triggerHaptic('tap');
    const member = membersMap[loan.memberId];
    if (!member) return;

    const message = formatSmsMessage({
      type: 'overdue_alert',
      memberName: member.name,
      groupName: group?.name,
      amount: loan.principal,
      language: i18n.language || 'hi'
    });

    sendSmsNotification(member.phone, message);
    showToast(`${t('home.sms_link_ready', 'SMS लिंक तैयार')}: ${member.name}`, 'info');
  };

  const handleSpeakBalance = () => {
    playChime('tap');
    triggerHaptic('tap');
    const lang = i18n.language || 'hi';
    const balanceTexts = {
      hi: `समूह का कुल जमा कोष ${balanceData.fundBalance} रुपये है। कुल बचत ${balanceData.totalSavings} रुपये और बकाया ऋण ${balanceData.loansOutstanding} रुपये है।`,
      sat: `ᱜᱟᱶᱛᱟ ᱨᱮᱱᱟᱜ ᱡᱚᱢᱟ ᱯᱩᱸᱡᱤ ${balanceData.fundBalance} ᱴᱟᱠᱟ ᱠᱟᱱᱟ ᱾ ᱢᱩᱴᱷ ᱵᱟᱪᱟᱣ ${balanceData.totalSavings} ᱴᱟᱠᱟ ᱟᱨ ᱵᱟᱹᱠᱤ ᱨᱤᱬ ${balanceData.loansOutstanding} ᱴᱟᱠᱟ ᱾`,
      ho: `समिति रेनाः कुल जमा ${balanceData.fundBalance} टका मेनाः। कुल बचत ${balanceData.totalSavings} टका आर बाकी लोन ${balanceData.loansOutstanding} टका मेनाः।`,
      mun: `समिति रेनाः कुल जमा ${balanceData.fundBalance} टका मेनाः। कुल बचत ${balanceData.totalSavings} टका आर बाकी ऋण ${balanceData.loansOutstanding} टका मेनाः।`,
      en: `Current group fund balance is ${balanceData.fundBalance} rupees. Total savings ${balanceData.totalSavings} rupees, and outstanding loans ${balanceData.loansOutstanding} rupees.`
    };
    const text = balanceTexts[lang] || balanceTexts.hi;
    speak(text, { lang });
  };

  const go = (page, params) => {
    playChime('tap');
    triggerHaptic('tap');
    if (params) onNavigate(page, params);
    else onNavigate(page);
  };

  return (
    <View style={tw`gap-4 w-full max-w-2xl self-center`}>
      {/* 1. Main Fund Balance Card */}
      <Pressable
        onPress={handleSpeakBalance}
        accessibilityRole="button"
        style={({ pressed }) => [tw`rounded-3xl shadow-md bg-[#0E3D2A]`, pressScale(pressed, 0.99)]}
      >
        <LinearGradient
          colors={['#165A3E', '#0E3D2A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={tw`rounded-3xl p-4 border border-emerald-700/50`}
        >
          <View style={tw`flex-row items-center justify-between mb-2`}>
            <Text style={tw`flex-shrink text-xs font-bold uppercase tracking-wider text-emerald-200`}>
              {t('home.group_balance')}
            </Text>
            <View style={tw`bg-white/20 px-2.5 py-1 rounded-full flex-row items-center gap-1`}>
              <Volume2 size={14} color="#FCD34D" />
              <Text style={tw`text-[11px] font-bold text-white`}>{t('home.listen', 'सुनें')}</Text>
            </View>
          </View>

          <Text style={tw`text-3xl font-black tracking-tight text-white`}>
            ₹{balanceData.fundBalance.toLocaleString('en-IN')}
          </Text>

          <View style={tw`mt-3 pt-3 border-t border-emerald-600/40 flex-row items-center justify-between gap-2`}>
            <Text style={tw`flex-shrink text-xs text-emerald-100 font-medium`}>
              {t('home.total_savings', 'कुल बचत')}: <Text style={tw`text-white font-bold`}>₹{balanceData.totalSavings.toLocaleString('en-IN')}</Text>
            </Text>
            <Text style={tw`flex-shrink text-xs text-emerald-100 font-medium`}>
              {t('home.loans_outstanding', 'बकाया ऋण')}: <Text style={tw`text-amber-300 font-bold`}>₹{balanceData.loansOutstanding.toLocaleString('en-IN')}</Text>
            </Text>
          </View>
        </LinearGradient>
      </Pressable>

      {/* 2. 4 Primary Action Tiles Grid */}
      <View>
        <Text style={tw`font-extrabold text-base text-slate-800 mb-2 px-1`}>
          {t('home.quick_actions')}
        </Text>

        <View style={tw`gap-2.5`}>
          <View style={tw`flex-row gap-2.5`}>
            {/* Meeting Tile */}
            <ActionTile
              onPress={() => go('meeting')}
              icon={Calendar}
              iconBox="bg-emerald-50"
              iconColor="#165A3E"
              title={t('home.meeting_tile')}
              subtitle={t('home.weekly_meeting', 'साप्ताहिक बैठक')}
            />

            {/* Savings Tile */}
            <ActionTile
              onPress={() => go('meeting', { step: 2 })}
              icon={PiggyBank}
              iconBox="bg-amber-50"
              iconColor="#E8892B"
              title={t('home.savings_tile')}
              subtitle={t('home.record_savings', 'बचत दर्ज करें')}
            />
          </View>

          <View style={tw`flex-row gap-2.5`}>
            {/* Loans Tile */}
            <ActionTile
              onPress={() => go('loans')}
              icon={HandCoins}
              iconBox="bg-rose-50"
              iconColor="#E11D48"
              badge={overdueLoans.length > 0 ? (
                <View style={tw`bg-rose-600 px-2 py-0.5 rounded-full`}>
                  <Text style={tw`text-[9px] font-black text-white uppercase`}>
                    {overdueLoans.length} {t('home.overdue', 'बाकी')}
                  </Text>
                </View>
              ) : null}
              title={t('home.loans_tile')}
              subtitle={t('home.new_loan_emi', 'नया ऋण व किस्त')}
            />

            {/* Reports & Score Tile */}
            <ActionTile
              onPress={() => go('reports')}
              icon={FileText}
              iconBox="bg-blue-50"
              iconColor="#2563EB"
              badge={scoreData ? (
                <View style={tw`bg-[#165A3E] px-2 py-0.5 rounded-full`}>
                  <Text style={tw`text-[9px] font-black text-white`}>
                    {scoreData.totalScore}/100
                  </Text>
                </View>
              ) : null}
              title={t('home.reports_tile')}
              subtitle={t('home.passbook_score', 'पासबुक व स्कोर')}
            />
          </View>
        </View>

        {/* Secretary CKYC & Member Document Hub Banner */}
        <Pressable
          onPress={() => go('ckyc')}
          accessibilityRole="button"
          style={({ pressed }) => [tw`mt-3 rounded-2xl shadow-sm bg-emerald-50`, pressScale(pressed, 0.98)]}
        >
          <LinearGradient
            colors={['#ECFDF5', '#F0FDFA', '#ECFDF5']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={tw`p-3 rounded-2xl border border-emerald-300/80 flex-row items-center justify-between gap-2.5 overflow-hidden`}
          >
            <View style={tw`flex-row items-center gap-2.5 min-w-0 flex-1`}>
              <View style={tw`w-9 h-9 rounded-xl bg-[#165A3E] items-center justify-center flex-shrink-0 shadow-sm`}>
                <UserCheck size={20} strokeWidth={2.2} color="#FFFFFF" />
              </View>
              <View style={tw`min-w-0 flex-1`}>
                <View style={tw`flex-row items-center gap-1.5 flex-wrap`}>
                  <Text numberOfLines={1} style={tw`flex-shrink font-black text-slate-900 text-xs`}>
                    {t('ckyc.title', 'सचिव CKYC व सदस्य केंद्र')}
                  </Text>
                  <View style={tw`bg-amber-400 px-1 py-0.5 rounded flex-shrink-0`}>
                    <Text style={tw`text-[8px] font-black text-slate-900 uppercase`}>CKYC</Text>
                  </View>
                </View>
                <Text numberOfLines={1} style={tw`text-[10px] text-slate-600 font-semibold mt-0.5`}>
                  {t('ckyc.subtitle', 'आधार, पैन व बैंक खाता सत्यापन')}
                </Text>
              </View>
            </View>

            <View style={tw`flex-row items-center gap-1 bg-white border border-emerald-200 px-2.5 py-1.5 rounded-xl flex-shrink-0 shadow-sm`}>
              <Text style={tw`text-[#165A3E] font-extrabold text-[11px]`}>{t('common.view', 'खोलें')}</Text>
              <ChevronRight size={14} color="#165A3E" />
            </View>
          </LinearGradient>
        </Pressable>
      </View>

      {/* 3. Upcoming Dues Alert (if any) */}
      {overdueLoans.length > 0 ? (
        <View style={tw`bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 gap-2.5`}>
          <View style={tw`flex-row items-center justify-between gap-2`}>
            <View style={tw`flex-row items-center gap-1.5 flex-shrink`}>
              <AlertTriangle size={16} color="#E11D48" />
              <Text style={tw`flex-shrink text-rose-800 font-bold text-xs`}>{t('home.upcoming_dues')}</Text>
            </View>
            <View style={tw`bg-rose-600 px-2 py-0.5 rounded-full`}>
              <Text style={tw`text-white text-[9px] font-black uppercase`}>
                {t('home.overdue', 'अतिदेय')}
              </Text>
            </View>
          </View>

          <View style={tw`gap-2`}>
            {overdueLoans.map((loan) => {
              const borrower = membersMap[loan.memberId] || { name: 'सदस्य' };
              return (
                <View
                  key={loan.id}
                  style={tw`bg-white rounded-xl p-2.5 border border-rose-200 flex-row items-center justify-between gap-2 shadow-sm`}
                >
                  <View style={tw`flex-row items-center gap-2.5 min-w-0 flex-shrink`}>
                    <View
                      style={[
                        tw`w-8 h-8 rounded-full items-center justify-center flex-shrink-0`,
                        { backgroundColor: borrower.avatarColor || '#E8892B' }
                      ]}
                    >
                      <Text style={tw`font-bold text-white text-xs`}>
                        {borrower.name.substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                    <View style={tw`min-w-0 flex-shrink`}>
                      <Text numberOfLines={1} style={tw`font-bold text-slate-800 text-xs`}>{borrower.name}</Text>
                      <Text numberOfLines={1} style={tw`text-[10px] text-rose-600 font-semibold`}>
                        ₹{loan.principal} • {t('home.overdue', 'अतिदेय')}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => handleSendReminderSms(loan)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      tw.style('min-h-[34px] px-2.5 rounded-lg flex-row items-center gap-1 flex-shrink-0', pressed ? 'bg-rose-700' : 'bg-rose-600'),
                      pressScale(pressed, 0.95)
                    ]}
                  >
                    <Send size={12} color="#FFFFFF" />
                    <Text style={tw`text-white font-bold text-xs`}>SMS</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* 4. Last Meeting & Score Teaser */}
      <View style={tw`gap-3`}>
        {/* Last Meeting Card */}
        <View style={tw`bg-white border border-slate-200 rounded-2xl p-4 justify-between`}>
          <View>
            <View style={tw`flex-row items-center justify-between mb-1`}>
              <Text style={tw`text-xs font-bold text-slate-400`}>{t('home.last_meeting')}</Text>
              <View style={tw`bg-emerald-50 px-2 py-0.5 rounded-full`}>
                <Text style={tw`text-emerald-700 text-[10px] font-bold`}>
                  {t('common.done', 'पूर्ण')}
                </Text>
              </View>
            </View>
            <Text style={tw`font-extrabold text-base text-slate-800`}>
              #{lastMeeting?.meetingNumber || 12}
            </Text>
            <Text style={tw`text-xs text-slate-500 mt-0.5 mb-3`}>
              {lastMeeting?.meetingDate || '16 अक्टूबर 2026'}
            </Text>
          </View>

          <Pressable
            onPress={() => go('meeting')}
            accessibilityRole="button"
            style={({ pressed }) => tw.style(
              'w-full py-2 px-3 rounded-xl flex-row items-center justify-between border border-slate-200',
              pressed ? 'bg-slate-100' : 'bg-slate-50'
            )}
          >
            <Text style={tw`text-[#165A3E] font-bold text-xs`}>{t('home.meeting_tile')}</Text>
            <ChevronRight size={14} color="#94A3B8" />
          </Pressable>
        </View>

        {/* Credit Score Card */}
        <LinearGradient
          colors={['rgba(255,251,235,0.6)', 'rgba(255,247,237,0.4)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={tw`border border-amber-200 rounded-2xl p-4 justify-between`}
        >
          <View>
            <View style={tw`flex-row items-center justify-between mb-1`}>
              <View style={tw`flex-row items-center gap-1 flex-shrink`}>
                <Award size={14} color="#E8892B" />
                <Text style={tw`flex-shrink text-xs font-bold text-amber-800`}>{t('score.title')}</Text>
              </View>
              <View style={tw`bg-[#165A3E] px-2 py-0.5 rounded-full`}>
                <Text style={tw`text-white text-[10px] font-bold`}>
                  {scoreData?.band || 'Good'}
                </Text>
              </View>
            </View>
            <Text style={tw`text-2xl font-black text-[#165A3E]`}>
              {scoreData?.totalScore || 78} <Text style={tw`text-xs text-slate-400 font-bold`}>/ 100</Text>
            </Text>
            <Text style={tw`text-[11px] text-slate-600 font-medium mt-0.5 mb-3`}>
              {t('score.band_excellent')}
            </Text>
          </View>

          <Pressable
            onPress={() => go('reports')}
            accessibilityRole="button"
            style={({ pressed }) => tw.style(
              'w-full py-2 px-3 rounded-xl flex-row items-center justify-between shadow-sm',
              pressed ? 'bg-[#d97706]' : 'bg-[#E8892B]'
            )}
          >
            <Text style={tw`text-white font-bold text-xs`}>{t('home.reports_tile')}</Text>
            <ChevronRight size={14} color="#FFFFFF" />
          </Pressable>
        </LinearGradient>
      </View>
    </View>
  );
}
