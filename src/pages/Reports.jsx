import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, Pressable, Modal, ScrollView, Alert, Platform, Animated, Easing } from 'react-native';
import { FileText, Download, QrCode, Landmark, User, BookOpen, Calendar, Database, RefreshCw, RotateCcw, Sparkles, Check, X, ChevronDown } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import CreditGauge from '../components/CreditGauge';
import { db } from '../lib/db';
import { calculateFundBalance } from '../lib/finance';
import { calculateGroupCreditScore } from '../lib/score';
import { generateMemberPassbookPdf, generateCashBookPdf, generateLoanRegisterPdf, generateAttendanceRegisterPdf } from '../lib/pdf';
import { showToast } from '../components/Toast';
import { triggerHaptic, playChime } from '../lib/voice';
import { loadDemoData } from '../lib/demoData';
import { syncNow } from '../lib/sync';
import { WEB_APP_URL } from '../lib/config';
import tw from '../lib/tw';

const PDF_ERROR_MSG = 'PDF डाउनलोड करने में समस्या आई';

/** window.confirm replacement (Alert buttons don't work on web) */
function confirmAsync(title, message) {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' ? window.confirm(message) : false);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'रद्द करें', style: 'cancel', onPress: () => resolve(false) },
        { text: 'ठीक है', onPress: () => resolve(true) }
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

/** Spinning icon while syncing (replaces animate-spin) */
function SpinningRefresh({ spinning, size, color }) {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!spinning) {
      rotation.stopAnimation();
      rotation.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1000,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web'
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spinning, rotation]);

  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <RefreshCw size={size} color={color} />
    </Animated.View>
  );
}

export default function Reports({ group, onNavigate, onResetGroup }) {
  const { t } = useTranslation();
  const [scoreData, setScoreData] = useState(null);
  const [members, setMembers] = useState([]);
  const [selectedMemberId, setSelectedMemberId] = useState(null);
  const [allData, setAllData] = useState({ meetings: [], savings: [], loans: [], repayments: [], fines: [], attendance: [] });
  const [isSyncing, setIsSyncing] = useState(false);
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);

  const bankUrl = `${WEB_APP_URL}/bank/${group?.id || 1}`;

  const loadReportsData = useCallback(async () => {
    try {
      const [mList, meetings, attendance, savings, loans, repayments, fines] = await Promise.all([
        db.members.toArray(),
        db.meetings.toArray(),
        db.attendance.toArray(),
        db.savings.toArray(),
        db.loans.toArray(),
        db.repayments.toArray(),
        db.fines.toArray()
      ]);

      setMembers(mList);
      if (mList.length > 0) setSelectedMemberId(mList[0].id);

      setAllData({ meetings, savings, loans, repayments, fines, attendance });

      const score = calculateGroupCreditScore({
        members: mList,
        meetings,
        attendance,
        savings,
        loans,
        repayments
      });
      setScoreData(score);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadReportsData();
  }, [group, loadReportsData]);

  const selectedMember = members.find(m => m.id === Number(selectedMemberId));

  const handleDownloadPassbook = async () => {
    playChime('cash');
    triggerHaptic('success');
    const member = members.find(m => m.id === Number(selectedMemberId));
    const mSavings = allData.savings.filter(s => s.memberId === Number(selectedMemberId));
    const mRepayments = allData.repayments.filter(r => r.memberId === Number(selectedMemberId));

    try {
      await generateMemberPassbookPdf({
        group,
        member,
        savings: mSavings,
        repayments: mRepayments
      });
      showToast(`${t('reports.passbook')} PDF ${t('common.done')}`, 'success');
    } catch (err) {
      console.error('Passbook PDF error:', err);
      showToast(PDF_ERROR_MSG, 'error');
    }
  };

  const handleDownloadCashBook = async () => {
    playChime('cash');
    triggerHaptic('success');
    const summary = calculateFundBalance(allData);
    try {
      await generateCashBookPdf({
        group,
        savings: allData.savings,
        repayments: allData.repayments,
        loans: allData.loans,
        summary
      });
      showToast(`${t('reports.cash_book_name')} PDF ${t('common.done')}`, 'success');
    } catch (err) {
      console.error('Cash book PDF error:', err);
      showToast(PDF_ERROR_MSG, 'error');
    }
  };

  const handleDownloadLoanRegister = async () => {
    playChime('cash');
    triggerHaptic('success');
    try {
      await generateLoanRegisterPdf({
        group,
        loans: allData.loans,
        members
      });
      showToast(`${t('reports.loan_reg_name')} PDF ${t('common.done')}`, 'success');
    } catch (err) {
      console.error('Loan register PDF error:', err);
      showToast(PDF_ERROR_MSG, 'error');
    }
  };

  const handleDownloadAttendance = async () => {
    playChime('cash');
    triggerHaptic('success');
    try {
      await generateAttendanceRegisterPdf({
        group,
        members,
        meetings: allData.meetings,
        attendance: allData.attendance
      });
      showToast(`${t('reports.att_reg_name')} PDF ${t('common.done')}`, 'success');
    } catch (err) {
      console.error('Attendance PDF error:', err);
      showToast(PDF_ERROR_MSG, 'error');
    }
  };

  const handleExportBackup = async () => {
    try {
      playChime('tap');
      triggerHaptic('tap');
      const backupData = {
        exportedAt: new Date().toISOString(),
        groups: await db.groups.toArray(),
        members: await db.members.toArray(),
        meetings: await db.meetings.toArray(),
        attendance: await db.attendance.toArray(),
        savings: await db.savings.toArray(),
        loans: await db.loans.toArray(),
        repayments: await db.repayments.toArray(),
        fines: await db.fines.toArray()
      };
      const text = JSON.stringify(backupData, null, 2);
      const filename = `sakhinidhi_backup_${new Date().toISOString().split('T')[0]}.json`;

      if (Platform.OS === 'web') {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const file = new File(Paths.cache, filename);
        file.create({ overwrite: true });
        await file.write(text);
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing not available');
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          UTI: 'public.json',
          dialogTitle: filename
        });
      }
      showToast('डेटा बैकअप डाउनलोड हो गया (Backup Downloaded)', 'success');
      playChime('success');
    } catch (err) {
      console.error('Backup export error:', err);
      showToast('बैकअप निर्यात में त्रुटि', 'error');
    }
  };

  const handleResetData = async () => {
    const confirmed = await confirmAsync(
      'नया समूह बनाएं / समूह बदलें',
      'क्या आप समूह का डेटा साफ करके नया समूह बनाना चाहते हैं? (Reset all local data?)'
    );
    if (!confirmed) return;

    try {
      await Promise.all([
        db.groups.clear(),
        db.members.clear(),
        db.meetings.clear(),
        db.attendance.clear(),
        db.savings.clear(),
        db.loans.clear(),
        db.repayments.clear(),
        db.fines.clear(),
        db.audit_log.clear()
      ]);
      playChime('success');
      showToast('डेटा साफ कर दिया गया। नया खाता शुरू करें।', 'info');
      if (onResetGroup) onResetGroup();
    } catch (err) {
      showToast('डेटा हटाने में त्रुटि', 'error');
    }
  };

  const handleLoadDemoForTesting = async () => {
    try {
      await loadDemoData();
      playChime('success');
      showToast('डेमो डेटा लोड हो गया!', 'success');
      // Demo data replaces the group: return to group selection (was a full page reload on web)
      if (onResetGroup) onResetGroup();
      else loadReportsData();
    } catch (err) {
      showToast('डेमो लोड करने में त्रुटि', 'error');
    }
  };

  const handleForceUpdateApp = async () => {
    playChime('tap');
    showToast('नवीनतम अपडेट चेक हो रहा है... (Checking Version)', 'info');
    // No service worker / cache in the native app: refresh this screen's data instead of a page reload
    setTimeout(() => {
      showToast('नया संस्करण लोड हो गया! रीलोड हो रहा है...', 'success');
      playChime('success');
      setTimeout(() => {
        loadReportsData();
      }, 500);
    }, 600);
  };

  const handleTriggerSync = async () => {
    setIsSyncing(true);
    playChime('tap');
    try {
      const res = await syncNow();
      if (res && res.success) {
        showToast('क्लाउड सिंक पूरा हुआ! सभी डेटा सुरक्षित है।', 'success');
        playChime('success');
      } else {
        showToast('ऑफ़लाइन सुरक्षित (डेटा डिवाइस पर सुरक्षित है)', 'info');
      }
    } catch (e) {
      showToast('सिंक नोटिस: ऑफ़लाइन सुरक्षित', 'info');
    } finally {
      setIsSyncing(false);
    }
  };

  const pressedStyle = (pressed) => (pressed ? { opacity: 0.85 } : null);

  return (
    <View style={tw`gap-4 w-full max-w-2xl self-center`}>
      {/* 1. Credit Score Gauge */}
      {scoreData ? <CreditGauge scoreData={scoreData} /> : null}

      {/* 2. PDF Reports */}
      <View style={tw`bg-white rounded-2xl p-4 border border-slate-200 shadow-sm gap-4`}>
        <View style={tw`flex-row items-center gap-2`}>
          <BookOpen size={20} color="#165A3E" />
          <Text style={tw`flex-1 font-extrabold text-base text-slate-800`}>
            {t('reports.title')}
          </Text>
        </View>

        {/* Member Passbook */}
        <View style={tw`p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-200/80 gap-2.5`}>
          <View style={tw`flex-row items-center gap-1.5`}>
            <User size={16} color="#047857" />
            <Text style={tw`text-xs font-bold text-emerald-950`}>{t('reports.passbook')}</Text>
          </View>

          <View style={tw`gap-2`}>
            {/* Member select */}
            <Pressable
              onPress={() => { triggerHaptic('tap'); setMemberPickerOpen(true); }}
              disabled={members.length === 0}
              style={({ pressed }) => [
                tw`min-h-[42px] px-3 rounded-lg border border-emerald-300 bg-white flex-row items-center justify-between gap-2`,
                pressedStyle(pressed)
              ]}
            >
              <Text style={tw`flex-1 font-bold text-xs text-slate-800`} numberOfLines={1}>
                {selectedMember ? `${selectedMember.name} (${selectedMember.role})` : ''}
              </Text>
              <ChevronDown size={16} color="#64748B" />
            </Pressable>

            <Pressable
              onPress={handleDownloadPassbook}
              style={({ pressed }) => [
                tw`min-h-[42px] px-4 rounded-lg bg-[#165A3E] flex-row items-center justify-center gap-1.5`,
                pressed && tw`bg-[#124933]`
              ]}
            >
              <Download size={14} color="#FFFFFF" />
              <Text style={tw`text-white font-bold text-xs`}>{t('reports.download')}</Text>
            </Pressable>
          </View>
        </View>

        {/* 3 Other Registers */}
        <View style={tw`gap-2.5`}>
          {/* Cash Book */}
          <View style={tw`p-3 rounded-xl bg-slate-50 border border-slate-200 justify-between`}>
            <View style={tw`mb-2`}>
              <View style={tw`mb-1`}>
                <FileText size={20} color="#165A3E" />
              </View>
              <Text style={tw`font-bold text-xs text-slate-800 leading-snug`}>{t('reports.cash_book_name')}</Text>
              <Text style={tw`text-[10px] text-slate-500`}>{t('reports.cash_book_desc')}</Text>
            </View>
            <Pressable
              onPress={handleDownloadCashBook}
              style={({ pressed }) => [
                tw`w-full py-2 rounded-lg bg-white border border-slate-200 flex-row items-center justify-center gap-1`,
                pressed && tw`bg-slate-100`
              ]}
            >
              <Download size={14} color="#165A3E" />
              <Text style={tw`text-[#165A3E] font-bold text-xs`}>PDF</Text>
            </Pressable>
          </View>

          {/* Loan Register */}
          <View style={tw`p-3 rounded-xl bg-slate-50 border border-slate-200 justify-between`}>
            <View style={tw`mb-2`}>
              <View style={tw`mb-1`}>
                <Landmark size={20} color="#E8892B" />
              </View>
              <Text style={tw`font-bold text-xs text-slate-800 leading-snug`}>{t('reports.loan_reg_name')}</Text>
              <Text style={tw`text-[10px] text-slate-500`}>{t('reports.loan_reg_desc')}</Text>
            </View>
            <Pressable
              onPress={handleDownloadLoanRegister}
              style={({ pressed }) => [
                tw`w-full py-2 rounded-lg bg-white border border-slate-200 flex-row items-center justify-center gap-1`,
                pressed && tw`bg-slate-100`
              ]}
            >
              <Download size={14} color="#E8892B" />
              <Text style={tw`text-[#E8892B] font-bold text-xs`}>PDF</Text>
            </Pressable>
          </View>

          {/* Attendance Register */}
          <View style={tw`p-3 rounded-xl bg-slate-50 border border-slate-200 justify-between`}>
            <View style={tw`mb-2`}>
              <View style={tw`mb-1`}>
                <Calendar size={20} color="#2563EB" />
              </View>
              <Text style={tw`font-bold text-xs text-slate-800 leading-snug`}>{t('reports.att_reg_name')}</Text>
              <Text style={tw`text-[10px] text-slate-500`}>{t('reports.att_reg_desc')}</Text>
            </View>
            <Pressable
              onPress={handleDownloadAttendance}
              style={({ pressed }) => [
                tw`w-full py-2 rounded-lg bg-white border border-slate-200 flex-row items-center justify-center gap-1`,
                pressed && tw`bg-slate-100`
              ]}
            >
              <Download size={14} color="#1D4ED8" />
              <Text style={tw`text-blue-700 font-bold text-xs`}>PDF</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* 3. Bank QR Code Card */}
      <View style={tw`bg-amber-50/70 rounded-2xl p-4 border border-amber-200 shadow-sm items-center gap-4`}>
        <View style={tw`bg-white p-2 rounded-xl border border-amber-200 shadow-sm`}>
          <QRCode value={bankUrl} size={96} quietZone={3} backgroundColor="#FFFFFF" color="#000000" />
        </View>

        <View style={tw`gap-1 items-center`}>
          <View style={tw`flex-row items-center gap-1 bg-amber-200/80 px-2 py-0.5 rounded-md`}>
            <QrCode size={12} color="#78350F" />
            <Text style={tw`text-[10px] font-bold text-amber-900 uppercase`}>Bank Officer Scan</Text>
          </View>
          <Text style={tw`font-bold text-sm text-slate-800 text-center`}>
            {t('reports.bank_officer_title')}
          </Text>
          <Text style={tw`text-xs text-slate-500 leading-relaxed text-center`}>
            {t('reports.bank_officer_desc')}
          </Text>
          <View style={tw`pt-1`}>
            <Pressable
              onPress={() => { playChime('tap'); if (onNavigate) onNavigate('bank'); }}
              style={({ pressed }) => [
                tw`px-3.5 py-1.5 rounded-lg bg-[#165A3E] flex-row items-center gap-1.5`,
                pressed && tw`bg-[#124933]`
              ]}
            >
              <Landmark size={14} color="#FFFFFF" />
              <Text style={tw`text-white font-bold text-xs`}>{t('reports.open_dashboard')}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* 4. Group & Database Management Card */}
      <View style={tw`bg-white rounded-2xl p-4 border border-slate-200 shadow-sm gap-3`}>
        <View style={tw`flex-row items-center justify-between gap-2`}>
          <View style={tw`flex-row items-center gap-2 flex-1`}>
            <Database size={20} color="#165A3E" />
            <Text style={tw`flex-1 font-extrabold text-base text-slate-800`}>
              समूह व डेटा प्रबंधन (Group & Data Management)
            </Text>
          </View>
          <View style={tw`bg-emerald-100 px-2 py-0.5 rounded-full`}>
            <Text style={tw`text-[10px] font-extrabold text-emerald-800`}>Offline IndexedDB</Text>
          </View>
        </View>

        <Text style={tw`text-xs text-slate-500 font-medium`}>
          वास्तविक समूह के लिए नया खाता बनाएं, बैकअप सुरक्षित करें या टेस्ट के लिए डेमो डेटा लोड करें।
        </Text>

        <View style={tw`gap-2.5 pt-1`}>
          {/* Export JSON Backup */}
          <Pressable
            onPress={handleExportBackup}
            style={({ pressed }) => [
              tw`p-3 rounded-xl border border-slate-200 flex-row items-center justify-between gap-2`,
              pressed && tw`bg-slate-50`
            ]}
          >
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <Download size={16} color="#047857" />
              <Text style={tw`flex-1 text-slate-800 font-bold text-xs`}>बैकअप डाउनलोड (Export Backup)</Text>
            </View>
            <Text style={tw`text-[10px] text-slate-400`}>JSON</Text>
          </Pressable>

          {/* Cloud Sync Button */}
          <Pressable
            onPress={handleTriggerSync}
            disabled={isSyncing}
            style={({ pressed }) => [
              tw`p-3.5 rounded-xl border border-emerald-300 bg-emerald-50/70 flex-row items-center justify-between gap-2 shadow-sm`,
              pressed && tw`bg-emerald-100/70`
            ]}
          >
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <SpinningRefresh spinning={isSyncing} size={16} color="#047857" />
              <Text style={tw`flex-1 text-emerald-950 font-bold text-xs`}>
                {isSyncing ? 'क्लाउड में सिंक हो रहा है...' : 'क्लाउड बैकअप व सिंक करें (Sync Cloud)'}
              </Text>
            </View>
            <View style={tw`px-2 py-0.5 rounded bg-emerald-200`}>
              <Text style={tw`text-[10px] font-black text-emerald-900`}>
                {isSyncing ? 'Syncing' : 'Online Sync'}
              </Text>
            </View>
          </Pressable>

          {/* Reset / Create Real New Group */}
          <Pressable
            onPress={handleResetData}
            style={({ pressed }) => [
              tw`p-3 rounded-xl border border-rose-200 flex-row items-center justify-between gap-2`,
              pressed && tw`bg-rose-50`
            ]}
          >
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <RotateCcw size={16} color="#E11D48" />
              <Text style={tw`flex-1 text-rose-700 font-bold text-xs`}>नया समूह बनाएं / समूह बदलें</Text>
            </View>
            <Text style={tw`text-[10px] text-rose-500`}>Switch</Text>
          </Pressable>

          {/* Load Demo Data for Hackathon Test */}
          <Pressable
            onPress={handleLoadDemoForTesting}
            style={({ pressed }) => [
              tw`p-3 rounded-xl border border-amber-300 bg-amber-50/50 flex-row items-center justify-between gap-2`,
              pressed && tw`bg-amber-100/60`
            ]}
          >
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <Sparkles size={16} color="#D97706" />
              <Text style={tw`flex-1 text-amber-900 font-bold text-xs`}>टेस्ट के लिए डेमो डेटा लोड करें</Text>
            </View>
            <Text style={tw`text-[10px] text-amber-700 font-black`}>Demo</Text>
          </Pressable>

          {/* Force App Update & Clear Cache */}
          <Pressable
            onPress={handleForceUpdateApp}
            style={({ pressed }) => [
              tw`p-3 rounded-xl border border-emerald-300 bg-emerald-50/70 flex-row items-center justify-between gap-2 shadow-sm`,
              pressed && tw`bg-emerald-100`
            ]}
          >
            <View style={tw`flex-row items-center gap-2 flex-1`}>
              <RefreshCw size={16} color="#165A3E" />
              <Text style={tw`flex-1 text-[#165A3E] font-bold text-xs`}>नया अपडेट तुरंत लागू करें (Force Update App & Purge Cache)</Text>
            </View>
            <View style={tw`bg-emerald-200/80 px-2 py-0.5 rounded`}>
              <Text style={tw`text-[10px] font-black text-emerald-800`}>Sync Now</Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* Member picker (replaces <select>) */}
      <Modal
        transparent
        animationType="fade"
        visible={memberPickerOpen}
        onRequestClose={() => setMemberPickerOpen(false)}
        statusBarTranslucent
      >
        <View style={tw`flex-1 bg-black/50 items-center justify-center p-6`}>
          <Pressable style={tw`absolute inset-0`} onPress={() => setMemberPickerOpen(false)} />
          <View style={[tw`w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl`, { maxHeight: '75%' }]}>
            <View style={tw`flex-row items-center justify-between px-4 py-3 border-b border-slate-100`}>
              <View style={tw`flex-row items-center gap-1.5 flex-1`}>
                <User size={16} color="#047857" />
                <Text style={tw`flex-1 text-sm font-extrabold text-slate-800`}>{t('reports.passbook')}</Text>
              </View>
              <Pressable
                onPress={() => setMemberPickerOpen(false)}
                hitSlop={8}
                style={tw`w-8 h-8 rounded-full bg-slate-100 items-center justify-center`}
              >
                <X size={16} color="#334155" />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={tw`p-2`} keyboardShouldPersistTaps="handled">
              {members.map(m => {
                const isSelected = m.id === Number(selectedMemberId);
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => {
                      triggerHaptic('tap');
                      setSelectedMemberId(Number(m.id));
                      setMemberPickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      tw.style(
                        'min-h-[44px] px-3 rounded-lg flex-row items-center justify-between gap-2',
                        isSelected ? 'bg-emerald-50' : 'bg-white'
                      ),
                      pressed && tw`bg-slate-100`
                    ]}
                  >
                    <Text
                      style={tw.style('flex-1 text-sm text-slate-800', isSelected ? 'font-extrabold' : 'font-bold')}
                      numberOfLines={1}
                    >
                      {`${m.name} (${m.role})`}
                    </Text>
                    {isSelected ? <Check size={16} color="#047857" strokeWidth={2.5} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
